import { db, type PaymentMethod, type PurchaseBatch, type Sale } from "@/lib/db";

export type DebtKind = "sale" | "purchase";
export type DebtStatus = "unpaid" | "partial" | "paid";

const EPS = 0.001;

/**
 * One financial obligation. For a sale that is exactly one record; for a
 * purchase the record is split into one row per product line, so `ids` holds
 * every row that makes up the invoice and the amounts are the invoice totals.
 */
export interface Debt {
  key: string;
  kind: DebtKind;
  ids: number[];
  ref: string;
  name: string;
  date: number;
  total: number;
  paid: number;
  remaining: number;
  info: string;
  partyId?: number;
}

/** Unsettled invoices first, then newest first. */
export function outstandingFirst(a: Debt, b: Debt) {
  const ao = a.remaining > EPS ? 1 : 0;
  const bo = b.remaining > EPS ? 1 : 0;
  if (ao !== bo) return bo - ao;
  return b.date - a.date;
}

export function debtStatusOf(total: number, paid: number): DebtStatus {
  if (total - paid <= EPS) return "paid";
  return paid > EPS ? "partial" : "unpaid";
}

const clampPaid = (total: number, paid: number) =>
  Math.min(Math.max(paid || 0, 0), Math.max(total || 0, 0));

export function saleToDebt(sale: Sale, fallbackName: string): Debt {
  const paid = clampPaid(sale.total, sale.paid);
  return {
    key: `sale-${sale.id}`,
    kind: "sale",
    ids: [sale.id!],
    ref: sale.invoiceNumber || `#${sale.id}`,
    name: sale.customerName || fallbackName,
    date: sale.date,
    total: sale.total,
    paid,
    remaining: Math.max(0, sale.total - paid),
    info: sale.items.map((i) => `${i.productName}×${i.quantity}`).join("، "),
    partyId: sale.customerId,
  };
}

/**
 * A purchase invoice is stored as one row per product line sharing a groupId
 * and invoiceNumber. Debts must show one obligation per invoice, so the rows
 * are grouped and their amounts summed instead of listed separately.
 */
export function purchasesToDebts(rows: PurchaseBatch[], nameOf: (id?: number) => string): Debt[] {
  const groups = new Map<string, PurchaseBatch[]>();
  for (const row of rows) {
    const key = row.groupId != null ? `g${row.groupId}` : `r${row.id}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  return Array.from(groups.values()).map((lines) => {
    const total = lines.reduce((a, l) => a + (l.total || 0), 0);
    const paid = lines.reduce((a, l) => a + clampPaid(l.total, l.paid), 0);
    const first = lines[0];
    return {
      key: `purchase-${first.groupId != null ? `g${first.groupId}` : `r${first.id}`}`,
      kind: "purchase" as const,
      ids: lines.map((l) => l.id!).sort((a, b) => a - b),
      ref: first.invoiceNumber || `#${first.id}`,
      name: nameOf(first.supplierId),
      date: Math.max(...lines.map((l) => l.date || 0)),
      total,
      paid,
      remaining: Math.max(0, total - paid),
      info: lines.map((l) => `${l.quantity} × ${l.unitPrice}`).join("، "),
      partyId: first.supplierId,
    };
  });
}

/**
 * Records one settlement against the invoice itself: the sale record is
 * credited, or for a purchase the amount is spread over the invoice's rows
 * (oldest row first) so no row is ever paid beyond its own total. A single
 * payment document is written and linked to the invoice.
 */
export async function settleDebt(debt: Debt, amount: number, paymentMethod: PaymentMethod) {
  const applied = Math.min(Math.max(amount, 0), debt.remaining);
  if (applied <= EPS) throw new Error("Invalid amount");

  let receiptNo = "";
  let paymentId = 0;

  await db.transaction("rw", db.payments, db.sales, db.purchases, db.settings, async () => {
    const settingsRows = await db.settings.toArray();
    const settings = settingsRows[0];
    if (!settings?.id) throw new Error("Settings not initialized");
    const next = (settings.paymentSeq || 0) + 1;
    await db.settings.update(settings.id, { paymentSeq: next });
    receiptNo = `R-${String(next).padStart(6, "0")}`;

    if (debt.kind === "sale") {
      const sale = await db.sales.get(debt.ids[0]);
      if (!sale) throw new Error("Sale not found");
      const newPaid = clampPaid(sale.total, sale.paid) + applied;
      await db.sales.update(sale.id!, {
        paid: newPaid,
        remaining: Math.max(0, sale.total - newPaid),
      });
    } else {
      let left = applied;
      for (const id of debt.ids) {
        if (left <= EPS) break;
        const row = await db.purchases.get(id);
        if (!row) continue;
        const rowPaid = clampPaid(row.total, row.paid);
        const rowRemaining = Math.max(0, row.total - rowPaid);
        if (rowRemaining <= EPS) continue;
        const part = Math.min(rowRemaining, left);
        const newPaid = rowPaid + part;
        await db.purchases.update(id, {
          paid: newPaid,
          remaining: Math.max(0, row.total - newPaid),
        });
        left -= part;
      }
    }

    paymentId = await db.payments.add({
      type: debt.kind === "sale" ? "customer" : "supplier",
      refType: debt.kind,
      refId: debt.ids[0],
      amount: applied,
      date: Date.now(),
      invoiceNumber: receiptNo,
      refInvoiceNumber: debt.ref,
      partyName: debt.name,
      refTotal: debt.total,
      balanceBefore: debt.remaining,
      balanceAfter: Math.max(0, debt.remaining - applied),
      paymentMethod,
    });
  });

  return { receiptNo, paymentId, applied };
}