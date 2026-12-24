import { db } from "./db";

/**
 * Single source of truth for profit figures. Used by the Profits page, the Dashboard and the PDF reports
 * so they can never disagree.
 *  - sale.total is already net of the invoice discount and sale.profit is already net of it too;
 *  - payments (including later debt payments and return credits) are NEVER income: only sales are;
 *  - a customer return refunds its value at the original (discounted) price and takes back the margin
 *    of resalable goods; damaged goods are a total loss, so the whole refunded value is lost profit;
 *  - expenses are subtracted once.
 */
export type ReturnsImpact = { value: number; profit: number };

export async function returnsImpact(
  lo: number,
  hi: number,
  opts: { customerId?: number; itemMatch?: (productId: number) => boolean } = {},
): Promise<ReturnsImpact> {
  const docs = (await db.stockDocs.where("date").between(lo, hi, true, true).toArray()).filter(
    (d) => d.kind === "customer_return" && (opts.customerId === undefined || d.partyId === opts.customerId),
  );
  if (!docs.length) return { value: 0, profit: 0 };
  const products = new Map((await db.products.toArray()).map((p) => [p.id!, p]));
  let value = 0, profit = 0;
  for (const d of docs) {
    const sale = d.refType === "sale" && d.refId ? await db.sales.get(d.refId) : undefined;
    const factor = sale && sale.discount && sale.subtotal ? sale.total / sale.subtotal : 1;
    for (const it of d.items) {
      if (opts.itemMatch && !opts.itemMatch(it.productId)) continue;
      const line = sale?.items.find((i) => i.productId === it.productId);
      const sell = line ? line.unitSellPrice * factor : it.unitValue;
      const cost = line?.unitPurchasePrice ?? products.get(it.productId)?.lastPurchasePrice ?? 0;
      value += it.quantity * sell;
      profit += it.condition === "damaged" ? it.quantity * sell : it.quantity * (sell - cost);
    }
  }
  return { value, profit };
}

export type PeriodFinance = {
  revenue: number; returnsValue: number; netRevenue: number;
  grossProfit: number; returnsProfit: number; profitAfterReturns: number;
  cogs: number; expenses: number; netProfit: number;
};

export async function periodFinance(lo: number, hi: number): Promise<PeriodFinance> {
  const [sales, expenses, ret] = await Promise.all([
    db.sales.where("date").between(lo, hi, true, true).toArray(),
    db.expenses.where("date").between(lo, hi, true, true).toArray(),
    returnsImpact(lo, hi),
  ]);
  const revenue = sales.reduce((a, s) => a + s.total, 0);
  const grossProfit = sales.reduce((a, s) => a + s.profit, 0);
  const exp = expenses.reduce((a, e) => a + e.amount, 0);
  const netRevenue = revenue - ret.value;
  const profitAfterReturns = grossProfit - ret.profit;
  return {
    revenue, returnsValue: ret.value, netRevenue,
    grossProfit, returnsProfit: ret.profit, profitAfterReturns,
    cogs: netRevenue - profitAfterReturns, expenses: exp, netProfit: profitAfterReturns - exp,
  };
}
