import {
  db,
  type MovementType,
  type PaymentMethod,
  type Product,
  type PurchaseBatch,
  type Sale,
  type StockDoc,
  type StockDocItem,
  type StockDocKind,
} from "./db";
import { movementActor, writeMovement } from "./stock";
import { logActivity } from "./activity";

/**
 * Transactional stock operations. Every function here:
 *  - runs in ONE Dexie transaction (all or nothing — a failure leaves nothing behind),
 *  - writes the ledger rows (movements) AND a permanent document (stockDocs),
 *  - is idempotent through `requestId` (unique index): a double click / retry returns the
 *    document that was already created instead of creating a second one.
 */

export const newRequestId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const EPS = 0.001;
const round = (n: number) => Math.round(n * 100) / 100;

export class StockOpError extends Error {
  constructor(public code: "invalid" | "insufficient" | "over_return" | "not_found", message: string) {
    super(message);
  }
}

const KIND_TO_MOVEMENT: Record<Exclude<StockDocKind, "purchase" | "exchange">, MovementType> = {
  customer_return: "customer_return",
  supplier_return: "supplier_return",
  damaged: "damaged",
  expired: "expired",
  lost: "lost",
  adjustment: "adjustment",
  inventory: "inventory",
  manual_in: "stock_in",
  manual_out: "stock_out",
};

async function nextDocNumber(): Promise<string> {
  const s = (await db.settings.toArray())[0];
  if (!s?.id) throw new StockOpError("invalid", "Settings not initialized");
  const next = (s.stockDocSeq || 0) + 1;
  await db.settings.update(s.id, { stockDocSeq: next });
  return `SD-${String(next).padStart(6, "0")}`;
}

/* ------------------------------ purchase ------------------------------ */

export type StockPurchaseInput = {
  requestId: string;
  productId: number;
  quantity: number;
  unitCost: number;
  date: number;
  supplier?: { id: number; name: string };
  paymentMethod: PaymentMethod;
  paid: number;
  note?: string;
};

/**
 * "Add stock" = a real purchase: purchase invoice (P-xxxxxx), ledger movement and
 * stock document. A supplier is optional; without one it is still a dated purchase.
 */
export async function recordStockPurchase(input: StockPurchaseInput): Promise<{ doc: StockDoc; invoiceNumber: string; duplicate: boolean }> {
  if (!(input.quantity > 0)) throw new StockOpError("invalid", "Quantity must be positive");
  if (input.unitCost < 0) throw new StockOpError("invalid", "Invalid cost");
  const actor = await movementActor();
  let result!: { doc: StockDoc; invoiceNumber: string; duplicate: boolean };
  await db.transaction("rw", db.products, db.movements, db.purchases, db.settings, db.stockDocs, async () => {
    const existing = await db.stockDocs.where("requestId").equals(input.requestId).first();
    if (existing) {
      result = { doc: existing, invoiceNumber: existing.refNumber || "", duplicate: true };
      return;
    }
    const product = await db.products.get(input.productId);
    if (!product) throw new StockOpError("not_found", "Product not found");
    const s = (await db.settings.toArray())[0];
    if (!s?.id) throw new StockOpError("invalid", "Settings not initialized");
    const seq = (s.purchaseSeq || 0) + 1;
    await db.settings.update(s.id, { purchaseSeq: seq });
    const invoiceNumber = `P-${String(seq).padStart(6, "0")}`;
    const total = round(input.quantity * input.unitCost);
    const paid = Math.min(total, Math.max(0, input.paid));
    const purchaseId = await db.purchases.add({
      productId: product.id!,
      supplierId: input.supplier?.id,
      quantity: input.quantity,
      unitPrice: input.unitCost,
      total,
      paid,
      date: input.date,
      groupId: input.date,
      invoiceNumber,
      note: input.note?.trim() || undefined,
      remaining: Math.max(0, total - paid),
      paymentMethod: input.paymentMethod,
    } as PurchaseBatch);
    const docNumber = await nextDocNumber();
    const mvId = await writeMovement({
      ...actor,
      product,
      type: "purchase",
      quantity: input.quantity,
      unitCost: input.unitCost,
      date: input.date,
      refType: "purchase",
      refId: purchaseId,
      reference: invoiceNumber,
      partyName: input.supplier?.name,
      note: input.note?.trim() || undefined,
    });
    if (input.unitCost > 0) {
      await db.products.update(product.id!, {
        firstPurchasePrice: product.firstPurchasePrice ?? input.unitCost,
        lastPurchasePrice: input.unitCost,
      });
    }
    const mv = (await db.movements.get(mvId))!;
    const doc: StockDoc = {
      number: docNumber,
      kind: "purchase",
      date: input.date,
      createdAt: Date.now(),
      requestId: input.requestId,
      items: [{
        productId: product.id!, productName: product.name, unit: product.unit, quantity: input.quantity,
        unitValue: input.unitCost, lineTotal: total, stockBefore: mv.stockBefore, stockAfter: mv.stockAfter,
      }],
      note: input.note?.trim() || undefined,
      partyType: input.supplier ? "supplier" : undefined,
      partyId: input.supplier?.id,
      partyName: input.supplier?.name,
      refType: "purchase",
      refId: purchaseId,
      refNumber: invoiceNumber,
      total,
      userId: actor.userId,
      userName: actor.userName,
    };
    const docId = await db.stockDocs.add(doc);
    await db.movements.update(mvId, { docId, docNumber });
    result = { doc: { ...doc, id: docId }, invoiceNumber, duplicate: false };
  });
  if (!result.duplicate) await logActivity("stock_in", `${result.doc.items[0].productName}: +${input.quantity} (${result.invoiceNumber})`, { type: "stockdoc", id: result.doc.number });
  return result;
}

/* ------------------------------ other operations ------------------------------ */

export type OpLine = {
  productId: number;
  quantity: number;
  /** Unit selling price (customer return) or unit cost (everything else). */
  unitValue?: number;
  /** Customer returns: resalable goods go back on the shelf, damaged ones never do. */
  condition?: "resalable" | "damaged";
  /** Inventory / adjustment: the counted quantity (stock is SET to this). */
  setTo?: number;
  /** Exchange: "in" = returned item, "out" = replacement item. */
  role?: "in" | "out";
};

export type StockOperationInput = {
  requestId: string;
  kind: Exclude<StockDocKind, "purchase">;
  date: number;
  lines: OpLine[];
  reason?: string;
  note?: string;
  party?: { type: "customer" | "supplier"; id?: number; name?: string };
  /** Original invoice: sale id, or the purchase rows (ids) of one purchase invoice. */
  ref?: { type: "sale"; id: number } | { type: "purchase"; ids: number[] };
};

async function creditSale(sale: Sale, amount: number, doc: { number: string; partyName?: string }) {
  const remaining = Math.max(0, sale.total - Math.min(Math.max(sale.paid || 0, 0), sale.total));
  const applied = Math.min(amount, remaining);
  if (applied <= EPS) return 0;
  const newPaid = Math.min(sale.total, (sale.paid || 0) + applied);
  await db.sales.update(sale.id!, { paid: newPaid, remaining: Math.max(0, sale.total - newPaid) });
  await db.payments.add({
    type: "customer", refType: "sale", refId: sale.id!, amount: round(applied), date: Date.now(),
    invoiceNumber: doc.number, docNumber: doc.number, kind: "return_credit",
    refInvoiceNumber: sale.invoiceNumber, partyName: doc.partyName, refTotal: sale.total,
    balanceBefore: remaining, balanceAfter: Math.max(0, remaining - applied),
  });
  return applied;
}

async function creditPurchaseRows(rows: PurchaseBatch[], amount: number, doc: { number: string; partyName?: string }) {
  let left = amount;
  let applied = 0;
  const invoiceTotal = rows.reduce((a, r) => a + r.total, 0);
  const before = rows.reduce((a, r) => a + Math.max(0, r.total - Math.min(Math.max(r.paid || 0, 0), r.total)), 0);
  for (const r of rows) {
    if (left <= EPS) break;
    const rowRemaining = Math.max(0, r.total - Math.min(Math.max(r.paid || 0, 0), r.total));
    if (rowRemaining <= EPS) continue;
    const part = Math.min(rowRemaining, left);
    const newPaid = Math.min(r.total, (r.paid || 0) + part);
    await db.purchases.update(r.id!, { paid: newPaid, remaining: Math.max(0, r.total - newPaid) });
    left -= part;
    applied += part;
  }
  if (applied > EPS) {
    await db.payments.add({
      type: "supplier", refType: "purchase", refId: rows[0].id!, amount: round(applied), date: Date.now(),
      invoiceNumber: doc.number, docNumber: doc.number, kind: "return_credit",
      refInvoiceNumber: rows[0].invoiceNumber, partyName: doc.partyName, refTotal: invoiceTotal,
      balanceBefore: before, balanceAfter: Math.max(0, before - applied),
    });
  }
  return applied;
}

/** Quantity of a product already returned against a given invoice (from saved documents). */
async function alreadyReturned(kind: StockDocKind, refType: "sale" | "purchase", refIds: number[], productId: number) {
  let n = 0;
  for (const id of refIds) {
    const docs = await db.stockDocs.where("refId").equals(id).toArray();
    for (const d of docs) {
      if (d.kind !== kind || d.refType !== refType) continue;
      for (const it of d.items) if (it.productId === productId) n += it.quantity;
    }
  }
  return n;
}

export async function recordStockOperation(input: StockOperationInput): Promise<{ doc: StockDoc; duplicate: boolean }> {
  if (!input.lines.length) throw new StockOpError("invalid", "No lines");
  const isCount = input.kind === "adjustment" || input.kind === "inventory";
  for (const l of input.lines) {
    if (isCount ? !(l.setTo !== undefined && l.setTo >= 0) : !(l.quantity > 0)) throw new StockOpError("invalid", "Invalid quantity");
  }
  if (!isCount && !input.reason?.trim() && ["damaged", "expired", "lost", "manual_in", "manual_out"].includes(input.kind)) {
    // a reason is part of the document; default it to the operation type instead of refusing
    input = { ...input, reason: input.kind };
  }
  const actor = await movementActor();
  let result!: { doc: StockDoc; duplicate: boolean };
  await db.transaction("rw", [db.products, db.movements, db.stockDocs, db.settings, db.sales, db.purchases, db.payments], async () => {
    const existing = await db.stockDocs.where("requestId").equals(input.requestId).first();
    if (existing) { result = { doc: existing, duplicate: true }; return; }

    // linked original invoice
    let sale: Sale | undefined;
    let purchaseRows: PurchaseBatch[] = [];
    let refNumber: string | undefined;
    let refId: number | undefined;
    if (input.ref?.type === "sale") {
      sale = await db.sales.get(input.ref.id);
      if (!sale) throw new StockOpError("not_found", "Sale not found");
      refId = sale.id; refNumber = sale.invoiceNumber || `#${sale.id}`;
    } else if (input.ref?.type === "purchase") {
      purchaseRows = (await db.purchases.bulkGet(input.ref.ids)).filter(Boolean) as PurchaseBatch[];
      if (!purchaseRows.length) throw new StockOpError("not_found", "Purchase not found");
      refId = purchaseRows[0].id; refNumber = purchaseRows[0].invoiceNumber || `#${purchaseRows[0].id}`;
    }

    const number = await nextDocNumber();
    const items: StockDocItem[] = [];
    const movementIds: number[] = [];
    let total = 0;

    for (const l of input.lines) {
      const product = (await db.products.get(l.productId)) as Product | undefined;
      if (!product) throw new StockOpError("not_found", "Product not found");

      // price defaults: the invoice's own price when linked, else product data
      let unitValue = l.unitValue;
      if (unitValue === undefined) {
        const soldLine = sale?.items.find((i) => i.productId === product.id);
        const boughtRow = purchaseRows.find((r) => r.productId === product.id);
        unitValue =
          input.kind === "customer_return" ? (soldLine ? round(soldLine.unitSellPrice * (sale && sale.discount && sale.subtotal ? sale.total / sale.subtotal : 1)) : undefined) ?? (product.lastPurchasePrice || 0) + (product.marginNormal || 0)
          : input.kind === "supplier_return" ? boughtRow?.unitPrice ?? product.lastPurchasePrice ?? 0
          : product.lastPurchasePrice ?? 0;
      }

      // returns cannot exceed what the original invoice contained
      if (input.kind === "customer_return" && sale) {
        const sold = sale.items.filter((i) => i.productId === product.id).reduce((a, i) => a + i.quantity, 0);
        const done = await alreadyReturned("customer_return", "sale", [sale.id!], product.id!);
        if (sold <= 0 || l.quantity + done > sold + EPS)
          throw new StockOpError("over_return", `${product.name}: sold ${sold}, already returned ${done}`);
      }
      if (input.kind === "supplier_return" && purchaseRows.length) {
        const bought = purchaseRows.filter((r) => r.productId === product.id).reduce((a, r) => a + r.quantity, 0);
        const done = await alreadyReturned("supplier_return", "purchase", purchaseRows.map((r) => r.id!), product.id!);
        if (bought <= 0 || l.quantity + done > bought + EPS)
          throw new StockOpError("over_return", `${product.name}: bought ${bought}, already returned ${done}`);
      }

      let mvType: MovementType;
      let delta: number | undefined;
      let setTo: number | undefined;
      let qty = l.quantity;
      if (input.kind === "exchange") {
        mvType = l.role === "out" ? "stock_out" : "customer_return";
        delta = l.role === "out" ? -l.quantity : l.condition === "damaged" ? 0 : l.quantity;
      } else {
        mvType = KIND_TO_MOVEMENT[input.kind];
        if (isCount) { setTo = l.setTo; qty = Math.abs((l.setTo ?? 0) - product.stock); }
        else if (input.kind === "customer_return" && l.condition === "damaged") delta = 0; // never becomes sellable stock
      }

      const mvId = await writeMovement({
        ...actor, product, type: mvType, quantity: qty, delta, setTo, unitCost: unitValue,
        date: input.date, refType: input.kind === "customer_return" && sale ? "sale" : input.kind === "supplier_return" && purchaseRows.length ? "purchase" : "stock",
        refId, reference: number, partyName: input.party?.name,
        note: [input.reason?.trim(), input.note?.trim(), l.condition === "damaged" ? "damaged" : ""].filter(Boolean).join(" — ") || undefined,
      });
      movementIds.push(mvId);
      const mv = (await db.movements.get(mvId))!;
      const lineTotal = round((isCount ? 0 : l.quantity) * (unitValue || 0));
      total += input.kind === "exchange" && l.role === "out" ? -lineTotal : lineTotal;
      items.push({
        productId: product.id!, productName: product.name, unit: product.unit, quantity: isCount ? qty : l.quantity,
        unitValue: unitValue || 0, lineTotal, condition: l.condition, stockBefore: mv.stockBefore, stockAfter: mv.stockAfter,
      });
    }
    total = round(total);

    // financial effect — the original invoice/purchase is never rewritten, only its settlement state
    let appliedToDebt = 0;
    const docInfo = { number, partyName: input.party?.name || sale?.customerName };
    if (input.kind === "customer_return" && total > EPS) {
      if (sale) appliedToDebt = await creditSale(sale, total, docInfo);
      else if (input.party?.type === "customer" && input.party.id) {
        const open = (await db.sales.where("customerId").equals(input.party.id).toArray())
          .filter((s) => s.total - Math.min(s.paid || 0, s.total) > EPS).sort((a, b) => a.date - b.date);
        for (const s of open) { if (total - appliedToDebt <= EPS) break; appliedToDebt += await creditSale(s, total - appliedToDebt, docInfo); }
      }
    }
    if (input.kind === "supplier_return" && total > EPS) {
      if (purchaseRows.length) appliedToDebt = await creditPurchaseRows(purchaseRows, total, docInfo);
      else if (input.party?.type === "supplier" && input.party.id) {
        const rows = (await db.purchases.where("supplierId").equals(input.party.id).toArray())
          .filter((r) => r.total - Math.min(r.paid || 0, r.total) > EPS).sort((a, b) => a.date - b.date);
        const byInvoice = new Map<string, PurchaseBatch[]>();
        rows.forEach((r) => { const k = r.groupId != null ? `g${r.groupId}` : `r${r.id}`; (byInvoice.get(k) || byInvoice.set(k, []).get(k)!).push(r); });
        for (const g of byInvoice.values()) { if (total - appliedToDebt <= EPS) break; appliedToDebt += await creditPurchaseRows(g, total - appliedToDebt, docInfo); }
      }
    }
    appliedToDebt = round(appliedToDebt);

    const doc: StockDoc = {
      number, kind: input.kind, date: input.date, createdAt: Date.now(), requestId: input.requestId, items,
      reason: input.reason?.trim() || undefined, note: input.note?.trim() || undefined,
      partyType: input.party?.type, partyId: input.party?.id ?? sale?.customerId ?? purchaseRows[0]?.supplierId,
      partyName: input.party?.name || sale?.customerName,
      refType: input.ref?.type, refId, refNumber, total,
      appliedToDebt: appliedToDebt || undefined,
      cashSettlement: input.kind === "customer_return" || input.kind === "supplier_return" ? round(Math.max(0, total - appliedToDebt)) : undefined,
      userId: actor.userId, userName: actor.userName,
    };
    const docId = await db.stockDocs.add(doc);
    for (const id of movementIds) await db.movements.update(id, { docId, docNumber: number });
    result = { doc: { ...doc, id: docId }, duplicate: false };
  });
  if (!result.duplicate) await logActivity("stock_operation", `${result.doc.number} ${input.kind}: ${result.doc.items.map((i) => `${i.productName}×${i.quantity}`).join(", ")}`, { type: "stockdoc", id: result.doc.number });
  return result;
}

/* ------------------------------ reconciliation ------------------------------ */

export type ReconRow = {
  productId: number;
  name: string;
  unit?: string;
  displayed: number;
  /** Stock according to the last ledger row. */
  ledger: number;
  /** Number of ledger rows whose "before" does not match the previous row's "after". */
  chainBreaks: number;
  movements: number;
  diff: number;
};

/**
 * Compares every product's displayed stock with its movement ledger.
 * Products with no movement at all have no ledger to compare (opening stock only).
 */
export async function reconcileStock(): Promise<{ rows: ReconRow[]; checked: number }> {
  const products = await db.products.toArray();
  const all = await db.movements.orderBy("id").toArray();
  const byProduct = new Map<number, typeof all>();
  for (const m of all) (byProduct.get(m.productId) || byProduct.set(m.productId, []).get(m.productId)!).push(m);
  const rows: ReconRow[] = [];
  let checked = 0;
  for (const p of products) {
    const list = byProduct.get(p.id!);
    if (!list?.length) continue;
    checked++;
    let breaks = 0;
    for (let i = 1; i < list.length; i++) if (Math.abs(list[i].stockBefore - list[i - 1].stockAfter) > 0.0005) breaks++;
    const ledger = list[list.length - 1].stockAfter;
    const diff = Math.round((p.stock - ledger) * 1000) / 1000;
    if (breaks || Math.abs(diff) > 0.0005) rows.push({ productId: p.id!, name: p.name, unit: p.unit, displayed: p.stock, ledger, chainBreaks: breaks, movements: list.length, diff });
  }
  return { rows, checked };
}
