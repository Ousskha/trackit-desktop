import { db, type PaymentMethod, type PurchaseBatch, type Sale, type Settings } from "./db";
import { showInvoicePreview } from "./invoice-preview";
import { type Lang } from "./i18n";
import { CSS, L, esc, fmt, head, payload } from "./reports";

/**
 * Filtered reports. Filters are combinable; every report prints: company name + logo, title,
 * period, the filters used, the detail rows, totals and the generation date.
 * Accounting rules:
 *  - a sale's "paid" already contains later debt payments, so payments are NEVER added on top of sales;
 *  - returns are applied against revenue/profit (customer returns) and purchases (supplier returns);
 *  - "return_credit" settlements are not cash payments.
 */
export type ReportKind = "sales" | "purchases" | "expenses" | "debts" | "profit" | "parties";
export type ReportFilters = {
  start?: number; end?: number;
  customerId?: number; supplierId?: number; productId?: number;
  category?: string; paymentMethod?: PaymentMethod | "";
  status?: "all" | "paid" | "partial" | "unpaid";
};

const T = {
  ar: { sales: "تقرير المبيعات", purchases: "تقرير المشتريات", expenses: "تقرير المصاريف", debts: "تقرير الديون", profit: "تقرير الأرباح", parties: "الزبناء والموردون", filters: "المرشحات", none: "بدون", status: "الحالة", paid: "مدفوع", partial: "جزئي", unpaid: "غير مدفوع", method: "طريقة الدفع", customerRet: "مرتجعات الزبناء", supplierRet: "مرتجعات الموردين", netRevenue: "المبيعات الصافية", grossProfit: "الربح قبل المرتجعات", retAdj: "تعديل المرتجعات", netProfit: "الربح الصافي", customersH: "الزبناء", suppliersH: "الموردون", total: "المجموع", balance: "الرصيد", ops: "عمليات", lineMode: "الأرقام محسوبة على الأسطر المطابقة فقط", kind: "النوع", type: "النوع", receivable: "ديون لنا", payable: "ديون علينا" },
  fr: { sales: "Rapport des ventes", purchases: "Rapport des achats", expenses: "Rapport des dépenses", debts: "Rapport des dettes", profit: "Rapport des bénéfices", parties: "Clients et fournisseurs", filters: "Filtres", none: "aucun", status: "Statut", paid: "Payé", partial: "Partiel", unpaid: "Impayé", method: "Mode de paiement", customerRet: "Retours clients", supplierRet: "Retours fournisseurs", netRevenue: "Ventes nettes", grossProfit: "Bénéfice avant retours", retAdj: "Ajustement des retours", netProfit: "Bénéfice net", customersH: "Clients", suppliersH: "Fournisseurs", total: "Total", balance: "Solde", ops: "Opérations", lineMode: "Montants calculés sur les lignes correspondantes uniquement", kind: "Type", type: "Type", receivable: "Créances", payable: "Dettes fournisseurs" },
  en: { sales: "Sales report", purchases: "Purchases report", expenses: "Expenses report", debts: "Debts report", profit: "Profit report", parties: "Customers & suppliers", filters: "Filters", none: "none", status: "Status", paid: "Paid", partial: "Partial", unpaid: "Unpaid", method: "Payment method", customerRet: "Customer returns", supplierRet: "Supplier returns", netRevenue: "Net sales", grossProfit: "Profit before returns", retAdj: "Returns adjustment", netProfit: "Net profit", customersH: "Customers", suppliersH: "Suppliers", total: "Total", balance: "Balance", ops: "Operations", lineMode: "Amounts are computed on the matching lines only", kind: "Type", type: "Type", receivable: "Receivable", payable: "Payable" },
};

const inRange = (d: number, f: ReportFilters) => (f.start === undefined || d >= f.start) && (f.end === undefined || d <= f.end);
const statusOf = (total: number, paid: number): "paid" | "partial" | "unpaid" => (total - paid <= 0.001 ? "paid" : paid > 0.001 ? "partial" : "unpaid");
const passStatus = (f: ReportFilters, total: number, paid: number) => !f.status || f.status === "all" || statusOf(total, paid) === f.status;

export async function showFilteredReport(s: Settings, lang: Lang, kind: ReportKind, f: ReportFilters) {
  const t = L[lang], x = T[lang], fm = fmt(lang);
  const [products, customers, suppliers] = await Promise.all([db.products.toArray(), db.customers.toArray(), db.suppliers.toArray()]);
  const prodCat = new Map(products.map((p) => [p.id!, (p.category || "").trim()]));
  const custName = new Map(customers.map((c) => [c.id!, c.name]));
  const supName = new Map(suppliers.map((c) => [c.id!, c.name]));
  const lo = f.start ?? 0, hi = f.end ?? 8.64e15;
  const itemMatch = (productId: number) => (f.productId === undefined || productId === f.productId) && (f.category === undefined || f.category === "" || prodCat.get(productId) === f.category);
  const lineFilter = f.productId !== undefined || (f.category !== undefined && f.category !== "");
  const statusLabel = (st: string) => (x as any)[st] || st;
  const methodLabel = (m?: string) => (m && (t as any)[m]) || m || "";

  // which filters were used (printed on the report)
  const used: string[] = [];
  if (f.customerId !== undefined) used.push(`${t.customer}: ${custName.get(f.customerId) || f.customerId}`);
  if (f.supplierId !== undefined) used.push(`${t.supplier}: ${supName.get(f.supplierId) || f.supplierId}`);
  if (f.productId !== undefined) used.push(`${t.product}: ${products.find((p) => p.id === f.productId)?.name || f.productId}`);
  if (f.category) used.push(`${t.category}: ${f.category}`);
  if (f.paymentMethod) used.push(`${x.method}: ${methodLabel(f.paymentMethod)}`);
  if (f.status && f.status !== "all") used.push(`${x.status}: ${statusLabel(f.status)}`);
  const period = f.start === undefined && f.end === undefined ? t.all : `${f.start !== undefined ? fm.date(f.start) : "…"} → ${f.end !== undefined ? fm.date(f.end) : "…"}`;
  const filtersLine = `<div class="meta" style="margin-bottom:8px"><b>${x.filters}:</b> ${used.length ? esc(used.join(" · ")) : x.none} · <b>${t.period}:</b> ${esc(period)}</div>`;
  const kpi = (l: string, v: string, c = "") => `<div class="kpi ${c}">${esc(l)}<b>${v}</b></div>`;
  const th = (cells: string[]) => `<thead><tr>${cells.map((c, i) => `<th${i === 1 ? ' class="l"' : ""}>${esc(c)}</th>`).join("")}</tr></thead>`;
  const none = (cols: number) => `<tr><td colspan="${cols}">${t.none}</td></tr>`;
  let title = "", kpis = "", table = "";

  /* ---- sales (also the base of profit) ---- */
  const loadSales = async (): Promise<(Sale & { _total: number; _profit: number })[]> => {
    const all = await db.sales.where("date").between(lo, hi, true, true).toArray();
    const out: (Sale & { _total: number; _profit: number })[] = [];
    for (const sl of all) {
      if (f.customerId !== undefined && sl.customerId !== f.customerId) continue;
      if (f.paymentMethod && sl.paymentMethod !== f.paymentMethod) continue;
      if (!passStatus(f, sl.total, sl.paid ?? sl.total)) continue;
      const items = lineFilter ? (sl.items || []).filter((i) => itemMatch(i.productId)) : sl.items || [];
      if (lineFilter && !items.length) continue;
      out.push({ ...sl, _total: lineFilter ? items.reduce((a, i) => a + i.lineTotal, 0) : sl.total, _profit: lineFilter ? items.reduce((a, i) => a + i.lineProfit, 0) : sl.profit });
    }
    return out.sort((a, b) => a.date - b.date);
  };

  if (kind === "sales") {
    title = x.sales;
    const rows = await loadSales();
    const tot = rows.reduce((a, r) => a + r._total, 0), paid = rows.reduce((a, r) => a + (lineFilter ? 0 : r.paid ?? r.total), 0);
    kpis = kpi(t.count, fm.qty(rows.length)) + kpi(t.revenue, fm.moneyC(tot)) + (lineFilter ? "" : kpi(t.paid, fm.moneyC(paid)) + kpi(t.remaining, fm.moneyC(tot - paid), tot - paid > 0 ? "bad" : ""));
    table = `<table>${th([t.date, t.invoice, t.customer, t.payment, t.price, ...(lineFilter ? [] : [t.paid, t.remaining, x.status])])}<tbody>${rows.map((r) => {
      const p = r.paid ?? r.total, rem = Math.max(0, r.total - p);
      return `<tr><td>${fm.dt(r.date)}</td><td>${esc(r.invoiceNumber || "")}</td><td class="l">${esc(r.customerName || t.walkin)}</td><td>${esc(methodLabel(r.paymentMethod))}</td><td>${fm.money(r._total)}</td>${lineFilter ? "" : `<td>${fm.money(p)}</td><td class="${rem > 0 ? "neg" : ""}">${fm.money(rem)}</td><td>${statusLabel(statusOf(r.total, p))}</td>`}</tr>`;
    }).join("") || none(8)}<tr class="tot"><td colspan="4">${x.total}</td><td>${fm.money(tot)}</td>${lineFilter ? "" : `<td>${fm.money(paid)}</td><td>${fm.money(tot - paid)}</td><td></td>`}</tr></tbody></table>${lineFilter ? `<div class="meta">${x.lineMode}</div>` : ""}`;
  }

  /* ---- purchases ---- */
  const loadPurchases = async () => {
    const rows = (await db.purchases.where("date").between(lo, hi, true, true).toArray()).filter((r: PurchaseBatch) =>
      (f.supplierId === undefined || r.supplierId === f.supplierId) && (!f.paymentMethod || r.paymentMethod === f.paymentMethod) && itemMatch(r.productId));
    const groups = new Map<string, { date: number; inv: string; sup?: number; total: number; paid: number; n: number; pm?: PaymentMethod }>();
    for (const r of rows) {
      const k = r.groupId != null ? `g${r.groupId}` : `r${r.id}`;
      const g = groups.get(k) || { date: r.date, inv: r.invoiceNumber || "", sup: r.supplierId, total: 0, paid: 0, n: 0, pm: r.paymentMethod };
      g.total += r.total; g.paid += Math.min(r.total, r.paid ?? r.total); g.n++; groups.set(k, g);
    }
    return [...groups.values()].filter((g) => passStatus(f, g.total, g.paid)).sort((a, b) => a.date - b.date);
  };
  if (kind === "purchases") {
    title = x.purchases;
    const g = await loadPurchases();
    const tot = g.reduce((a, r) => a + r.total, 0), paid = g.reduce((a, r) => a + r.paid, 0);
    kpis = kpi(t.count, fm.qty(g.length)) + kpi(t.purchTotal, fm.moneyC(tot)) + kpi(t.paid, fm.moneyC(paid)) + kpi(t.remaining, fm.moneyC(tot - paid), tot - paid > 0 ? "bad" : "");
    table = `<table>${th([t.date, t.invoice, t.supplier, t.payment, t.items, t.price, t.paid, t.remaining])}<tbody>${g.map((r) => `<tr><td>${fm.dt(r.date)}</td><td>${esc(r.inv)}</td><td class="l">${esc(supName.get(r.sup!) || "")}</td><td>${esc(methodLabel(r.pm))}</td><td>${r.n}</td><td>${fm.money(r.total)}</td><td>${fm.money(r.paid)}</td><td class="${r.total - r.paid > 0.001 ? "neg" : ""}">${fm.money(Math.max(0, r.total - r.paid))}</td></tr>`).join("") || none(8)}<tr class="tot"><td colspan="5">${x.total}</td><td>${fm.money(tot)}</td><td>${fm.money(paid)}</td><td>${fm.money(tot - paid)}</td></tr></tbody></table>`;
  }

  /* ---- expenses ---- */
  if (kind === "expenses") {
    title = x.expenses;
    const rows = (await db.expenses.where("date").between(lo, hi, true, true).toArray())
      .filter((e) => (!f.category || e.category === f.category) && (!f.paymentMethod || e.paymentMethod === f.paymentMethod)).sort((a, b) => a.date - b.date);
    const tot = rows.reduce((a, e) => a + e.amount, 0);
    const byCat = new Map<string, number>(); rows.forEach((e) => byCat.set(e.category || "—", (byCat.get(e.category || "—") || 0) + e.amount));
    kpis = kpi(t.count, fm.qty(rows.length)) + kpi(t.total, fm.moneyC(tot)) + [...byCat.entries()].slice(0, 4).map(([c, v]) => kpi(c, fm.moneyC(v))).join("");
    table = `<table>${th([t.date, t.desc, t.category, t.payment, t.amount])}<tbody>${rows.map((e) => `<tr><td>${fm.date(e.date)}</td><td class="l">${esc(e.description)}</td><td>${esc(e.category || "")}</td><td>${esc(methodLabel(e.paymentMethod))}</td><td>${fm.money(e.amount)}</td></tr>`).join("") || none(5)}<tr class="tot"><td colspan="4">${x.total}</td><td>${fm.money(tot)}</td></tr></tbody></table>`;
  }

  /* ---- debts (open balances) ---- */
  if (kind === "debts") {
    title = x.debts;
    const sales = (await db.sales.toArray()).filter((r) => (f.customerId === undefined || r.customerId === f.customerId) && inRange(r.date, f) && r.total - Math.min(r.paid ?? r.total, r.total) > 0.001 && passStatus(f, r.total, r.paid ?? r.total));
    const purchases = f.customerId !== undefined ? [] : (await loadPurchases()).filter((g) => g.total - g.paid > 0.001);
    const rowsC = f.supplierId !== undefined ? [] : sales.sort((a, b) => a.date - b.date);
    const sumC = rowsC.reduce((a, r) => a + (r.total - Math.min(r.paid ?? r.total, r.total)), 0), sumS = purchases.reduce((a, g) => a + (g.total - g.paid), 0);
    kpis = kpi(x.receivable, fm.moneyC(sumC), sumC > 0 ? "good" : "") + kpi(x.payable, fm.moneyC(sumS), sumS > 0 ? "bad" : "") + kpi(x.balance, fm.moneyC(sumC - sumS));
    const rc = rowsC.map((r) => { const p = Math.min(r.paid ?? r.total, r.total); return `<tr><td>${fm.date(r.date)}</td><td>${esc(r.invoiceNumber || "")}</td><td class="l">${esc(r.customerName || t.walkin)}</td><td>${x.receivable}</td><td>${fm.money(r.total)}</td><td>${fm.money(p)}</td><td class="neg">${fm.money(r.total - p)}</td></tr>`; }).join("");
    const rs = purchases.map((g) => `<tr><td>${fm.date(g.date)}</td><td>${esc(g.inv)}</td><td class="l">${esc(supName.get(g.sup!) || "")}</td><td>${x.payable}</td><td>${fm.money(g.total)}</td><td>${fm.money(g.paid)}</td><td class="neg">${fm.money(g.total - g.paid)}</td></tr>`).join("");
    table = `<table>${th([t.date, t.invoice, t.customer + " / " + t.supplier, x.type, t.price, t.paid, t.remaining])}<tbody>${rc + rs || none(7)}<tr class="tot"><td colspan="6">${x.receivable}</td><td>${fm.money(sumC)}</td></tr><tr class="tot"><td colspan="6">${x.payable}</td><td>${fm.money(sumS)}</td></tr></tbody></table>`;
  }

  /* ---- profit: sales − cost − returns − expenses (payments are not income) ---- */
  if (kind === "profit") {
    title = x.profit;
    const rows = await loadSales();
    const revenue = rows.reduce((a, r) => a + r._total, 0), gross = rows.reduce((a, r) => a + r._profit, 0);
    // customer returns in the period: refund value, and the profit they take back
    const docs = (await db.stockDocs.where("date").between(lo, hi, true, true).toArray()).filter((d) => d.kind === "customer_return" && (f.customerId === undefined || d.partyId === f.customerId));
    let retValue = 0, retProfit = 0;
    for (const d of docs) {
      const sale = d.refType === "sale" && d.refId ? await db.sales.get(d.refId) : undefined;
      for (const it of d.items) {
        if (!itemMatch(it.productId)) continue;
        const line = sale?.items.find((i) => i.productId === it.productId);
        const disc = sale && sale.discount && sale.subtotal ? sale.total / sale.subtotal : 1; const sell = line ? line.unitSellPrice * disc : it.unitValue, cost = line?.unitPurchasePrice ?? products.find((p) => p.id === it.productId)?.lastPurchasePrice ?? 0;
        retValue += it.quantity * sell;
        retProfit += it.condition === "damaged" ? it.quantity * sell : it.quantity * (sell - cost); // damaged goods are a loss, resalable ones just undo the margin
      }
    }
    const expenses = lineFilter || f.customerId !== undefined ? 0 : (await db.expenses.where("date").between(lo, hi, true, true).toArray()).reduce((a, e) => a + e.amount, 0);
    const net = gross - retProfit - expenses;
    kpis = kpi(t.revenue, fm.moneyC(revenue)) + kpi(x.customerRet, fm.moneyC(retValue)) + kpi(x.netRevenue, fm.moneyC(revenue - retValue)) + kpi(x.grossProfit, fm.moneyC(gross), "good") + kpi(x.retAdj, fm.moneyC(-retProfit), retProfit > 0 ? "bad" : "") + kpi(t.expenses, fm.moneyC(expenses)) + kpi(x.netProfit, fm.moneyC(net), net < 0 ? "bad" : "good");
    table = `<table>${th([t.date, t.invoice, t.customer, t.price, t.profit])}<tbody>${rows.map((r) => `<tr><td>${fm.dt(r.date)}</td><td>${esc(r.invoiceNumber || "")}</td><td class="l">${esc(r.customerName || t.walkin)}</td><td>${fm.money(r._total)}</td><td>${fm.money(r._profit)}</td></tr>`).join("") || none(5)}<tr class="tot"><td colspan="3">${x.total}</td><td>${fm.money(revenue)}</td><td>${fm.money(gross)}</td></tr></tbody></table>`;
  }

  /* ---- customers & suppliers ---- */
  if (kind === "parties") {
    title = x.parties;
    const sales = await db.sales.where("date").between(lo, hi, true, true).toArray();
    const purchases = await db.purchases.where("date").between(lo, hi, true, true).toArray();
    const cRows = customers.filter((c) => f.customerId === undefined || c.id === f.customerId).map((c) => {
      const mine = sales.filter((s2) => s2.customerId === c.id);
      const total = mine.reduce((a, r) => a + r.total, 0), paid = mine.reduce((a, r) => a + Math.min(r.total, r.paid ?? r.total), 0);
      return { name: c.name, n: mine.length, total, paid };
    }).filter((r) => r.n > 0 || (f.customerId !== undefined));
    const sRows = suppliers.filter((c) => f.supplierId === undefined || c.id === f.supplierId).map((c) => {
      const mine = purchases.filter((p) => p.supplierId === c.id);
      const total = mine.reduce((a, r) => a + r.total, 0), paid = mine.reduce((a, r) => a + Math.min(r.total, r.paid ?? r.total), 0);
      return { name: c.name, n: new Set(mine.map((m) => m.groupId ?? m.id)).size, total, paid };
    }).filter((r) => r.n > 0 || (f.supplierId !== undefined));
    const part = (label: string, rows: typeof cRows) => `<tr class="sec"><td colspan="5"><h2>${esc(label)}</h2></td></tr>` + (rows.map((r) => `<tr><td class="l">${esc(r.name)}</td><td>${r.n}</td><td>${fm.money(r.total)}</td><td>${fm.money(r.paid)}</td><td class="${r.total - r.paid > 0.001 ? "neg" : ""}">${fm.money(Math.max(0, r.total - r.paid))}</td></tr>`).join("") || none(5)) + `<tr class="tot"><td>${x.total}</td><td>${rows.reduce((a, r) => a + r.n, 0)}</td><td>${fm.money(rows.reduce((a, r) => a + r.total, 0))}</td><td>${fm.money(rows.reduce((a, r) => a + r.paid, 0))}</td><td>${fm.money(rows.reduce((a, r) => a + Math.max(0, r.total - r.paid), 0))}</td></tr>`;
    kpis = kpi(x.customersH, fm.qty(cRows.length)) + kpi(x.suppliersH, fm.qty(sRows.length)) + kpi(x.receivable, fm.moneyC(cRows.reduce((a, r) => a + Math.max(0, r.total - r.paid), 0))) ;
    table = `<table><thead><tr><th class="l">${t.customer} / ${t.supplier}</th><th>${x.ops}</th><th>${t.price}</th><th>${t.paid}</th><th>${t.remaining}</th></tr></thead><tbody>${part(x.customersH, cRows)}${part(x.suppliersH, sRows)}</tbody></table>`;
  }

  const html = `${head(s, lang, title, fm.dt(Date.now()))}${filtersLine}<div class="kpis">${kpis}</div>${table}<div class="meta" style="margin-top:8px">${t.generated}: ${fm.dt(Date.now())}</div>`;
  void CSS;
  showInvoicePreview(payload(lang, title, `report-${kind}-${new Date().toISOString().slice(0, 10)}.pdf`, html));
}
