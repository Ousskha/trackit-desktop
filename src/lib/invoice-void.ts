import { db, type Payment, type PurchaseBatch, type Sale, type StockDoc, type VoidInfo } from "./db";
import { currentUser } from "./auth";
import { movementActor, writeMovement } from "./stock";

/**
 * Invoice cancellation ("void"). An invoice is never physically deleted once it exists:
 *  - the row stays (history / numbering / audit) with its amounts and quantities zeroed, so every report,
 *    balance and debt list that sums invoices automatically excludes it;
 *  - the original figures are kept in `voided.original`, with who / when / why;
 *  - stock is restored (sales) or removed (purchases) through normal ledger movements;
 *  - debt payments already received/made are NEVER deleted: a negative `void_refund` payment records the refund
 *    so the cash report stays truthful;
 *  - invoices with return documents are refused (returns are permanent documents of their own).
 */

export type VoidBlocker =
  | { code: "already_voided" }
  | { code: "has_returns"; docs: string[] }
  | { code: "stock_too_low"; product: string; have: number; need: number }
  | { code: "not_found" };

export type VoidAnalysis = {
  ok: boolean;
  blockers: VoidBlocker[];
  /** Real payments (debt settlements) that will be refunded. */
  payments: Payment[];
  refund: number;
  /** Everything paid on the invoice (counter payment + settlements). */
  paidTotal: number;
  total: number;
  partyName?: string;
  number?: string;
  items: { productId: number; name: string; qty: number }[];
};

const realPayments = (all: Payment[]) => all.filter((p) => p.kind !== "return_credit" && p.kind !== "void_refund" && p.amount > 0);

async function relatedDocs(refType: "sale" | "purchase", ids: number[]): Promise<StockDoc[]> {
  const set = new Set(ids);
  return (await db.stockDocs.toArray()).filter((d) => d.refType === refType && d.refId !== undefined && set.has(d.refId));
}

export async function analyzeSaleVoid(saleId: number): Promise<VoidAnalysis> {
  const sale = await db.sales.get(saleId);
  const base: VoidAnalysis = { ok: false, blockers: [], payments: [], refund: 0, paidTotal: 0, total: 0, items: [] };
  if (!sale) return { ...base, blockers: [{ code: "not_found" }] };
  if (sale.voided) return { ...base, blockers: [{ code: "already_voided" }], number: sale.invoiceNumber };
  const docs = await relatedDocs("sale", [saleId]);
  const pays = realPayments((await db.payments.where("type").equals("customer").toArray()).filter((p) => p.refType === "sale" && p.refId === saleId));
  const blockers: VoidBlocker[] = [];
  if (docs.length) blockers.push({ code: "has_returns", docs: docs.map((d) => d.number) });
  const refund = round(pays.reduce((a, p) => a + p.amount, 0));
  return {
    ok: blockers.length === 0, blockers, payments: pays, refund, paidTotal: sale.paid, total: sale.total,
    partyName: sale.customerName, number: sale.invoiceNumber,
    items: sale.items.map((i) => ({ productId: i.productId, name: i.productName, qty: i.quantity })),
  };
}

export async function analyzePurchaseVoid(rowIds: number[]): Promise<VoidAnalysis> {
  const rows = (await db.purchases.bulkGet(rowIds)).filter(Boolean) as PurchaseBatch[];
  const base: VoidAnalysis = { ok: false, blockers: [], payments: [], refund: 0, paidTotal: 0, total: 0, items: [] };
  if (!rows.length) return { ...base, blockers: [{ code: "not_found" }] };
  if (rows.every((r) => r.voided)) return { ...base, blockers: [{ code: "already_voided" }], number: rows[0].invoiceNumber };
  const docs = await relatedDocs("purchase", rowIds);
  const idSet = new Set(rowIds);
  const pays = realPayments((await db.payments.where("type").equals("supplier").toArray()).filter((p) => p.refType === "purchase" && idSet.has(p.refId)));
  const blockers: VoidBlocker[] = [];
  if (docs.length) blockers.push({ code: "has_returns", docs: docs.map((d) => d.number) });
  const need = new Map<number, number>();
  for (const r of rows) need.set(r.productId, (need.get(r.productId) || 0) + r.quantity);
  for (const [pid, q] of need) {
    const p = await db.products.get(pid);
    if (p && p.stock + 1e-9 < q) blockers.push({ code: "stock_too_low", product: p.name, have: p.stock, need: q });
  }
  const sup = rows[0].supplierId ? await db.suppliers.get(rows[0].supplierId) : undefined;
  const names = new Map((await db.products.bulkGet([...need.keys()])).filter(Boolean).map((p) => [p!.id!, p!.name] as const));
  return {
    ok: blockers.length === 0, blockers, payments: pays, refund: round(pays.reduce((a, p) => a + p.amount, 0)),
    paidTotal: rows.reduce((a, r) => a + r.paid, 0), total: rows.reduce((a, r) => a + r.total, 0),
    partyName: sup?.name, number: rows[0].invoiceNumber,
    items: [...need].map(([productId, qty]) => ({ productId, name: names.get(productId) || "?", qty })),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

async function actor() {
  const u = await currentUser().catch(() => undefined);
  return { byId: u?.id, byName: u?.name };
}

function checkReason(reason: string) {
  const r = (reason || "").trim();
  if (r.length < 3) throw new Error("reason_required");
  return r;
}

export async function voidSale(saleId: number, reason: string): Promise<{ refund: number }> {
  const why = checkReason(reason);
  const who = await actor();
  const mv = await movementActor();
  let refund = 0;
  await db.transaction("rw", [db.sales, db.products, db.movements, db.payments, db.stockDocs, db.activity], async () => {
    const sale = await db.sales.get(saleId);
    if (!sale) throw new Error("not_found");
    if (sale.voided) throw new Error("already_voided");
    if ((await relatedDocs("sale", [saleId])).length) throw new Error("has_returns");
    const pays = realPayments((await db.payments.where("type").equals("customer").toArray()).filter((p) => p.refType === "sale" && p.refId === saleId));
    refund = round(pays.reduce((a, p) => a + p.amount, 0));
    const qty = new Map<number, number>();
    for (const i of sale.items) qty.set(i.productId, (qty.get(i.productId) || 0) + i.quantity);
    for (const [pid, q] of qty) {
      const p = await db.products.get(pid);
      if (!p) continue; // product deleted meanwhile: nothing to restock
      await writeMovement({ ...mv, product: p, type: "adjustment", delta: q, date: Date.now(), refType: "sale", refId: saleId, reference: sale.invoiceNumber, partyName: sale.customerName, note: `invoice cancelled: ${why}` });
    }
    const now = Date.now();
    if (refund > 0) {
      await db.payments.add({ type: "customer", refType: "sale", refId: saleId, amount: -refund, date: now, kind: "void_refund", refInvoiceNumber: sale.invoiceNumber, partyName: sale.customerName, note: `refund — invoice cancelled: ${why}`, paymentMethod: pays[pays.length - 1]?.paymentMethod });
    }
    const info: VoidInfo = { at: now, byId: who.byId, byName: who.byName, reason: why, original: { total: sale.total, paid: sale.paid, profit: sale.profit, subtotal: sale.subtotal, discount: sale.discount, remaining: sale.remaining, items: sale.items, refunded: refund } };
    await db.sales.update(saleId, { voided: info, total: 0, paid: 0, profit: 0, remaining: 0, subtotal: undefined, discount: undefined, items: [] });
    await db.activity.add({ action: "sale_void", details: `${sale.invoiceNumber || "#" + saleId} | ${why} | total ${sale.total} | paid ${sale.paid} | refunded ${refund}`, refType: "sale", refId: saleId, userId: who.byId, userName: who.byName || "?", date: now });
  });
  return { refund };
}

export async function voidPurchase(rowIds: number[], reason: string): Promise<{ refund: number }> {
  const why = checkReason(reason);
  const who = await actor();
  const mv = await movementActor();
  let refund = 0;
  await db.transaction("rw", [db.purchases, db.products, db.movements, db.payments, db.stockDocs, db.suppliers, db.activity], async () => {
    const rows = (await db.purchases.bulkGet(rowIds)).filter(Boolean) as PurchaseBatch[];
    if (!rows.length) throw new Error("not_found");
    if (rows.every((r) => r.voided)) throw new Error("already_voided");
    if ((await relatedDocs("purchase", rowIds)).length) throw new Error("has_returns");
    const idSet = new Set(rowIds);
    const pays = realPayments((await db.payments.where("type").equals("supplier").toArray()).filter((p) => p.refType === "purchase" && idSet.has(p.refId)));
    refund = round(pays.reduce((a, p) => a + p.amount, 0));
    const live = rows.filter((r) => !r.voided);
    const qty = new Map<number, number>();
    for (const r of live) qty.set(r.productId, (qty.get(r.productId) || 0) + r.quantity);
    const sup = rows[0].supplierId ? await db.suppliers.get(rows[0].supplierId) : undefined;
    for (const [pid, q] of qty) {
      const p = await db.products.get(pid);
      if (!p) continue;
      await writeMovement({ ...mv, product: p, type: "adjustment", delta: -q, date: Date.now(), refType: "purchase", refId: rows[0].id, reference: rows[0].invoiceNumber, partyName: sup?.name, note: `invoice cancelled: ${why}` }); // throws if stock would go negative
    }
    const now = Date.now();
    if (refund > 0) {
      await db.payments.add({ type: "supplier", refType: "purchase", refId: rows[0].id!, amount: -refund, date: now, kind: "void_refund", refInvoiceNumber: rows[0].invoiceNumber, partyName: sup?.name, note: `refund — invoice cancelled: ${why}`, paymentMethod: pays[pays.length - 1]?.paymentMethod });
    }
    let total = 0, paid = 0;
    for (const r of live) {
      total += r.total; paid += r.paid;
      const info: VoidInfo = { at: now, byId: who.byId, byName: who.byName, reason: why, original: { quantity: r.quantity, unitPrice: r.unitPrice, total: r.total, paid: r.paid, remaining: r.remaining, discount: r.discount, refunded: refund } };
      await db.purchases.update(r.id!, { voided: info, quantity: 0, total: 0, paid: 0, remaining: 0, discount: undefined });
    }
    // the product's "last purchase price" must not keep pointing at a cancelled invoice
    for (const [pid] of qty) {
      const p = await db.products.get(pid);
      const mine = live.find((r) => r.productId === pid);
      if (!p || !mine || p.lastPurchasePrice !== mine.unitPrice) continue;
      const left = (await db.purchases.where("productId").equals(pid).toArray()).filter((r) => !r.voided && r.quantity > 0).sort((a, b) => b.date - a.date || (b.id || 0) - (a.id || 0));
      if (left[0]) await db.products.update(pid, { lastPurchasePrice: left[0].unitPrice });
    }
    await db.activity.add({ action: "purchase_void", details: `${rows[0].invoiceNumber || "#" + rows[0].id} | ${why} | total ${total} | paid ${paid} | refunded ${refund}`, refType: "purchase", refId: rows[0].id, userId: who.byId, userName: who.byName || "?", date: now });
  });
  return { refund };
}
