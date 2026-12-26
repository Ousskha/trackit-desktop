import { db, type PaymentMethod, type PurchaseBatch, type Sale, type Settings } from "./db";
import { showInvoicePreview } from "./invoice-preview";
import { type Lang } from "./i18n";
import { CSS, L, esc, fmt, head, payload, expenseCategoryLabel } from "./reports";
import { returnsImpact } from "./finance";

/**
 * Filtered reports. Filters are combinable; every report prints: company name + logo, title,
 * period, the filters used, the detail rows, totals and the generation date.
 * Accounting rules:
 *  - a sale's "paid" already contains later debt payments, so payments are NEVER added on top of sales;
 *  - returns are applied against revenue/profit (customer returns) and purchases (supplier returns);
 *  - "return_credit" settlements are not cash payments.
 */
export type ReportKind = "sales" | "purchases" | "expenses" | "debts" | "profit" | "parties" | "statement" | "performance" | "cash" | "movements" | "stockperf" | "returns";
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

const X2 = {
  ar: { statement: "كشف حساب", performance: "أداء المنتجات والفئات", cash: "ملخص المدفوعات والصندوق", movements: "حركات المخزون", stockperf: "أداء المخزون", returns: "تقرير المرتجعات", sold: "مباع", bought: "مشترى", retIn: "مرتجع زبائن", retOut: "مرتجع موردين", lossQ: "تالف/منتهي/مفقود", adjQ: "تعديل", curStock: "المخزون الحالي", stockVal: "قيمة المخزون", sell: "نسبة التصريف", dead: "راكد", partyH: "الطرف", docNo: "الوثيقة", cond: "الحالة", credited: "خصم من الدين", cashBack: "نقداً", pickParty: "اختر زبوناً أو مورداً", invoiced: "المفوتر", received: "المقبوض", paidOut: "المدفوع", credits: "أرصدة المرتجعات", balance: "الرصيد", payments: "الدفعات", returns: "المرتجعات", receipt: "الوصل", qty: "الكمية", revenue: "الإيراد", profit: "الربح", byCategory: "حسب الفئة", byProduct: "حسب المنتج", cashIn: "مقبوضات", cashOut: "مدفوعات", expenses: "مصاريف", net: "الصافي", method: "الطريقة", before: "قبل", after: "بعد", mtype: "النوع", ref: "المرجع", doc: "الوثيقة", amount: "المبلغ", note: "من الفواتير" },
  fr: { statement: "Relevé de compte", performance: "Performance produits et catégories", cash: "Résumé des paiements et caisse", movements: "Mouvements de stock", stockperf: "Performance du stock", returns: "Rapport des retours", sold: "Vendu", bought: "Acheté", retIn: "Retours clients", retOut: "Retours fourn.", lossQ: "Casse/périmé/perdu", adjQ: "Ajust.", curStock: "Stock actuel", stockVal: "Valeur du stock", sell: "Écoulement", dead: "Dormant", partyH: "Tiers", docNo: "Document", cond: "État", credited: "Imputé sur dette", cashBack: "Espèces", pickParty: "Choisissez un client ou un fournisseur", invoiced: "Facturé", received: "Encaissé", paidOut: "Payé", credits: "Avoirs de retour", balance: "Solde", payments: "Paiements", returns: "Retours", receipt: "Reçu", qty: "Qté", revenue: "Chiffre d'affaires", profit: "Bénéfice", byCategory: "Par catégorie", byProduct: "Par produit", cashIn: "Encaissements", cashOut: "Décaissements", expenses: "Dépenses", net: "Net", method: "Mode", before: "Avant", after: "Après", mtype: "Type", ref: "Réf.", doc: "Document", amount: "Montant", note: "" },
  en: { statement: "Account statement", performance: "Product & category performance", cash: "Payments & cash summary", movements: "Stock movements", stockperf: "Stock performance", returns: "Returns report", sold: "Sold", bought: "Bought", retIn: "Customer ret.", retOut: "Supplier ret.", lossQ: "Damaged/expired/lost", adjQ: "Adjust.", curStock: "Current stock", stockVal: "Stock value", sell: "Sell-through", dead: "No sales", partyH: "Party", docNo: "Document", cond: "Condition", credited: "Applied to debt", cashBack: "Cash", pickParty: "Select a customer or a supplier", invoiced: "Invoiced", received: "Received", paidOut: "Paid", credits: "Return credits", balance: "Balance", payments: "Payments", returns: "Returns", receipt: "Receipt", qty: "Qty", revenue: "Revenue", profit: "Profit", byCategory: "By category", byProduct: "By product", cashIn: "Cash in", cashOut: "Cash out", expenses: "Expenses", net: "Net", method: "Method", before: "Before", after: "After", mtype: "Type", ref: "Ref", doc: "Document", amount: "Amount", note: "" },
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
    const all = (await db.sales.where("date").between(lo, hi, true, true).toArray()).filter((r) => !r.voided);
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
    const rows = (await db.purchases.where("date").between(lo, hi, true, true).toArray()).filter((r: PurchaseBatch) => !r.voided &&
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
    const byCat = new Map<string, number>(); rows.forEach((e) => byCat.set(expenseCategoryLabel(e.category, lang) || "—", (byCat.get(expenseCategoryLabel(e.category, lang) || "—") || 0) + e.amount));
    kpis = kpi(t.count, fm.qty(rows.length)) + kpi(t.total, fm.moneyC(tot)) + [...byCat.entries()].slice(0, 4).map(([c, v]) => kpi(c, fm.moneyC(v))).join("");
    table = `<table>${th([t.date, t.desc, t.category, t.payment, t.amount])}<tbody>${rows.map((e) => `<tr><td>${fm.date(e.date)}</td><td class="l">${esc(e.description)}</td><td>${esc(expenseCategoryLabel(e.category, lang))}</td><td>${esc(methodLabel(e.paymentMethod))}</td><td>${fm.money(e.amount)}</td></tr>`).join("") || none(5)}<tr class="tot"><td colspan="4">${x.total}</td><td>${fm.money(tot)}</td></tr></tbody></table>`;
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
    const ri = await returnsImpact(lo, hi, { customerId: f.customerId, itemMatch });
    const retValue = ri.value, retProfit = ri.profit;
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

  /* ---- statements, performance, cash summary, stock movements ---- */
  const x2 = X2[lang];
  if (kind === "statement") {
    const isCust = f.customerId !== undefined;
    if (!isCust && f.supplierId === undefined) throw new Error(x2.pickParty);
    title = `${x2.statement} — ${isCust ? custName.get(f.customerId!) : supName.get(f.supplierId!)}`;
    let docsRows = "", invoiced = 0, settled = 0, paymentsHtml = "", credits = 0, cashPaid = 0;
    if (isCust) {
      const sales = (await db.sales.where("customerId").equals(f.customerId!).toArray()).filter((r) => !r.voided && inRange(r.date, f)).sort((a, b) => a.date - b.date);
      const ids = new Set(sales.map((r) => r.id!));
      invoiced = sales.reduce((a, r) => a + r.total, 0); settled = sales.reduce((a, r) => a + Math.min(r.total, r.paid ?? r.total), 0);
      docsRows = sales.map((r) => { const p = Math.min(r.total, r.paid ?? r.total); return `<tr><td>${fm.date(r.date)}</td><td>${esc(r.invoiceNumber || "")}</td><td>${fm.money(r.total)}</td><td>${fm.money(p)}</td><td class="${r.total - p > 0.001 ? "neg" : ""}">${fm.money(Math.max(0, r.total - p))}</td></tr>`; }).join("");
      const pays = (await db.payments.where("type").equals("customer").toArray()).filter((r) => r.refType === "sale" && ids.has(r.refId) || (r.refType === "sale" && inRange(r.date, f) && sales.some((q) => q.id === r.refId))).sort((a, b) => a.date - b.date);
      for (const r of pays) { if (r.kind === "return_credit") credits += r.amount; else cashPaid += r.amount; }
      paymentsHtml = pays.map((r) => `<tr><td>${fm.date(r.date)}</td><td>${esc(r.invoiceNumber || r.docNumber || "")}</td><td>${esc(r.refInvoiceNumber || "")}</td><td>${r.kind === "return_credit" ? esc(x2.credits) : esc(methodLabel(r.paymentMethod))}</td><td>${fm.money(r.amount)}</td></tr>`).join("");
    } else {
      const rows = (await db.purchases.where("supplierId").equals(f.supplierId!).toArray()).filter((r) => !r.voided && inRange(r.date, f));
      const groups = new Map<string, { date: number; no?: string; total: number; paid: number; ids: number[] }>();
      for (const r of rows) { const k = String(r.groupId ?? `s${r.id}`); const g = groups.get(k) || { date: r.date, no: r.invoiceNumber, total: 0, paid: 0, ids: [] }; g.total += r.total; g.paid += Math.min(r.total, r.paid ?? r.total); g.ids.push(r.id!); groups.set(k, g); }
      const list = [...groups.values()].sort((a, b) => a.date - b.date);
      invoiced = list.reduce((a, g) => a + g.total, 0); settled = list.reduce((a, g) => a + g.paid, 0);
      docsRows = list.map((g) => `<tr><td>${fm.date(g.date)}</td><td>${esc(g.no || "")}</td><td>${fm.money(g.total)}</td><td>${fm.money(g.paid)}</td><td class="${g.total - g.paid > 0.001 ? "neg" : ""}">${fm.money(Math.max(0, g.total - g.paid))}</td></tr>`).join("");
      const allIds = new Set(list.flatMap((g) => g.ids));
      const pays = (await db.payments.where("type").equals("supplier").toArray()).filter((r) => allIds.has(r.refId)).sort((a, b) => a.date - b.date);
      for (const r of pays) { if (r.kind === "return_credit") credits += r.amount; else cashPaid += r.amount; }
      paymentsHtml = pays.map((r) => `<tr><td>${fm.date(r.date)}</td><td>${esc(r.invoiceNumber || r.docNumber || "")}</td><td>${esc(r.refInvoiceNumber || "")}</td><td>${r.kind === "return_credit" ? esc(x2.credits) : esc(methodLabel(r.paymentMethod))}</td><td>${fm.money(r.amount)}</td></tr>`).join("");
    }
    // returns documents of this party in the period (customer returns / supplier returns)
    const retDocs = (await db.stockDocs.where("date").between(lo, hi, true, true).toArray()).filter((d) => (isCust ? d.kind === "customer_return" && d.partyId === f.customerId : d.kind === "supplier_return" && d.partyId === f.supplierId)).sort((a2, b2) => a2.date - b2.date);
    const retTotal = retDocs.reduce((a2, d) => a2 + d.total, 0);
    const retHtml = retDocs.map((d) => `<tr><td>${fm.date(d.date)}</td><td>${esc(d.number)}</td><td>${esc(d.refNumber || "")}</td><td>${fm.money(d.appliedToDebt || 0)}</td><td>${fm.money(d.total)}</td></tr>`).join("");
    const bal = Math.max(0, invoiced - settled);
    kpis = kpi(x2.invoiced, fm.moneyC(invoiced)) + kpi(isCust ? x2.received : x2.paidOut, fm.moneyC(settled), "good") + kpi(x2.returns, fm.moneyC(retTotal)) + kpi(x2.balance, fm.moneyC(bal), bal > 0 ? "bad" : "");
    table = `<table>${th([t.date, t.invoice, t.price, t.paid, t.remaining])}<tbody>${docsRows || none(5)}<tr class="tot"><td colspan="2">${x.total}</td><td>${fm.money(invoiced)}</td><td>${fm.money(settled)}</td><td>${fm.money(bal)}</td></tr></tbody></table><h2 style="margin-top:12px">${x2.payments}</h2><table>${th([t.date, x2.receipt, t.invoice, x2.method, x2.amount])}<tbody>${paymentsHtml || none(5)}</tbody></table><h2 style="margin-top:12px">${x2.returns}</h2><table>${th([t.date, x2.doc, t.invoice, x2.credits, x2.amount])}<tbody>${retHtml || none(5)}<tr class="tot"><td colspan="4">${x.total}</td><td>${fm.money(retTotal)}</td></tr></tbody></table>`;
  }

  if (kind === "performance") {
    title = x2.performance;
    const rows = await loadSales();
    const byP = new Map<number, { name: string; qty: number; rev: number; profit: number }>();
    const byC = new Map<string, { qty: number; rev: number; profit: number }>();
    for (const sl of rows) {
      const factor = sl.discount && sl.subtotal ? sl.total / sl.subtotal : 1; // discount spread over lines
      for (const it of sl.items || []) {
        if (!itemMatch(it.productId)) continue;
        const rev = it.lineTotal * factor, pr = it.lineProfit - it.lineTotal * (1 - factor);
        const a = byP.get(it.productId) || { name: it.productName, qty: 0, rev: 0, profit: 0 }; a.qty += it.quantity; a.rev += rev; a.profit += pr; byP.set(it.productId, a);
        const cn = prodCat.get(it.productId) || "—"; const c = byC.get(cn) || { qty: 0, rev: 0, profit: 0 }; c.qty += it.quantity; c.rev += rev; c.profit += pr; byC.set(cn, c);
      }
    }
    const pl = [...byP.values()].sort((a, b) => b.rev - a.rev), cl = [...byC.entries()].sort((a, b) => b[1].rev - a[1].rev);
    const rev = pl.reduce((a, r) => a + r.rev, 0), pr = pl.reduce((a, r) => a + r.profit, 0);
    kpis = kpi(x2.revenue, fm.moneyC(rev)) + kpi(x2.profit, fm.moneyC(pr), "good") + kpi(t.count, fm.qty(pl.length));
    table = `<h2>${x2.byCategory}</h2><table>${th([t.category, x2.qty, x2.revenue, x2.profit])}<tbody>${cl.map(([n, v]) => `<tr><td class="l">${esc(n)}</td><td>${fm.qty(v.qty)}</td><td>${fm.money(v.rev)}</td><td>${fm.money(v.profit)}</td></tr>`).join("") || none(4)}</tbody></table><h2 style="margin-top:12px">${x2.byProduct}</h2><table>${th([t.product, x2.qty, x2.revenue, x2.profit])}<tbody>${pl.map((v) => `<tr><td class="l">${esc(v.name)}</td><td>${fm.qty(v.qty)}</td><td>${fm.money(v.rev)}</td><td>${fm.money(v.profit)}</td></tr>`).join("") || none(4)}<tr class="tot"><td colspan="2">${x.total}</td><td>${fm.money(rev)}</td><td>${fm.money(pr)}</td></tr></tbody></table>`;
  }

  if (kind === "cash") {
    title = x2.cash;
    const meths = ["cash", "cheque", "transfer"] as const;
    const inM: Record<string, number> = { cash: 0, cheque: 0, transfer: 0 }, outM: Record<string, number> = { cash: 0, cheque: 0, transfer: 0 };
    const allPay = await db.payments.toArray();
    const paysBySale = new Map<number, number>(), paysByPurchaseRow = new Map<number, number>();
    for (const p of allPay) { if (p.type === "customer") paysBySale.set(p.refId, (paysBySale.get(p.refId) || 0) + p.amount); else paysByPurchaseRow.set(p.refId, (paysByPurchaseRow.get(p.refId) || 0) + p.amount); }
    for (const sl of await db.sales.where("date").between(lo, hi, true, true).toArray()) { // money received at the counter = paid minus later debt payments (those are counted below by their own date)
      const initial = Math.max(0, (sl.paid ?? sl.total) - (paysBySale.get(sl.id!) || 0)); inM[sl.paymentMethod || "cash"] += initial;
    }
    for (const p of allPay) if (p.type === "customer" && p.kind !== "return_credit" && inRange(p.date, f)) inM[p.paymentMethod || "cash"] += p.amount;
    for (const pu of await db.purchases.where("date").between(lo, hi, true, true).toArray()) {
      const initial = Math.max(0, (pu.paid ?? pu.total) - (paysByPurchaseRow.get(pu.id!) || 0)); outM[pu.paymentMethod || "cash"] += initial;
    }
    for (const p of allPay) if (p.type === "supplier" && p.kind !== "return_credit" && inRange(p.date, f)) outM[p.paymentMethod || "cash"] += p.amount;
    const exps = await db.expenses.where("date").between(lo, hi, true, true).toArray();
    for (const e of exps) outM[e.paymentMethod || "cash"] += e.amount;
    const tin = meths.reduce((a, m) => a + inM[m], 0), tout = meths.reduce((a, m) => a + outM[m], 0);
    kpis = kpi(x2.cashIn, fm.moneyC(tin), "good") + kpi(x2.cashOut, fm.moneyC(tout), "bad") + kpi(x2.net, fm.moneyC(tin - tout), tin - tout < 0 ? "bad" : "good");
    table = `<table>${th([x2.method, x2.cashIn, x2.cashOut, x2.net])}<tbody>${meths.map((m) => `<tr><td class="l">${esc(methodLabel(m))}</td><td>${fm.money(inM[m])}</td><td>${fm.money(outM[m])}</td><td>${fm.money(inM[m] - outM[m])}</td></tr>`).join("")}<tr class="tot"><td class="l">${x.total}</td><td>${fm.money(tin)}</td><td>${fm.money(tout)}</td><td>${fm.money(tin - tout)}</td></tr></tbody></table><div class="meta" style="margin-top:6px">${x2.expenses}: ${fm.money(exps.reduce((a, e) => a + e.amount, 0))}</div>`;
  }

  if (kind === "movements") {
    title = x2.movements;
    const mv = (await db.movements.where("date").between(lo, hi, true, true).toArray()).filter((m) => itemMatch(m.productId)).sort((a, b) => a.date - b.date || (a.id || 0) - (b.id || 0));
    const inQ = mv.reduce((a, m) => a + Math.max(0, m.stockAfter - m.stockBefore), 0), outQ = mv.reduce((a, m) => a + Math.max(0, m.stockBefore - m.stockAfter), 0);
    kpis = kpi(t.count, fm.qty(mv.length)) + kpi(x2.cashIn.replace(/.*/, "+"), fm.qty(inQ), "good") + kpi("−", fm.qty(outQ), "bad");
    table = `<table>${th([t.date, t.product, x2.mtype, x2.qty, x2.before, x2.after, x2.ref, x2.doc])}<tbody>${mv.map((m) => `<tr><td>${fm.dt(m.date)}</td><td class="l">${esc(m.productName)}</td><td>${esc((t.types as Record<string, string>)[m.type] || m.type)}</td><td>${fm.qty(m.stockAfter - m.stockBefore)}</td><td>${fm.qty(m.stockBefore)}</td><td>${fm.qty(m.stockAfter)}</td><td>${esc(m.reference || "")}</td><td>${esc(m.docNumber || "")}</td></tr>`).join("") || none(8)}</tbody></table>`;
  }

  if (kind === "stockperf") {
    title = x2.stockperf;
    const mv = (await db.movements.where("date").between(lo, hi, true, true).toArray()).filter((m) => itemMatch(m.productId));
    const agg = new Map<number, { sold: number; bought: number; retIn: number; retOut: number; loss: number; adj: number }>();
    for (const m of mv) {
      const a = agg.get(m.productId) || { sold: 0, bought: 0, retIn: 0, retOut: 0, loss: 0, adj: 0 }; const d = m.stockAfter - m.stockBefore;
      if (m.type === "sale") a.sold += -d; else if (m.type === "purchase") a.bought += d; else if (m.type === "customer_return") a.retIn += d;
      else if (m.type === "supplier_return") a.retOut += -d; else if (m.type === "damaged" || m.type === "expired" || m.type === "lost") a.loss += -d; else a.adj += d;
      agg.set(m.productId, a);
    }
    const list = products.filter((p) => itemMatch(p.id!)).map((p) => {
      const a = agg.get(p.id!) || { sold: 0, bought: 0, retIn: 0, retOut: 0, loss: 0, adj: 0 };
      const val = p.stock * (p.lastPurchasePrice ?? p.firstPurchasePrice ?? 0);
      const net = a.sold - a.retIn;
      return { p, a, val, net, sell: net + p.stock > 0 ? (net / (net + p.stock)) * 100 : 0 };
    }).filter((r) => lineFilter || r.p.stock !== 0 || Object.values(r.a).some((v) => v !== 0)).sort((x1, y1) => y1.net - x1.net);
    const totVal = list.reduce((a2, r) => a2 + r.val, 0), dead = list.filter((r) => r.net <= 0 && r.p.stock > 0).length;
    kpis = kpi(t.count, fm.qty(list.length)) + kpi(x2.stockVal, fm.moneyC(totVal)) + kpi(x2.dead, fm.qty(dead), dead ? "bad" : "");
    table = `<table>${th([t.product, x2.sold, x2.bought, x2.retIn, x2.retOut, x2.lossQ, x2.adjQ, x2.curStock, x2.stockVal, x2.sell])}<tbody>${list.map((r) => `<tr><td class="l">${esc(r.p.name)}</td><td>${fm.qty(r.a.sold)}</td><td>${fm.qty(r.a.bought)}</td><td>${fm.qty(r.a.retIn)}</td><td>${fm.qty(r.a.retOut)}</td><td>${fm.qty(r.a.loss)}</td><td>${fm.qty(r.a.adj)}</td><td>${fm.qty(r.p.stock)}</td><td>${fm.money(r.val)}</td><td class="${r.net <= 0 && r.p.stock > 0 ? "neg" : ""}">${r.net <= 0 && r.p.stock > 0 ? esc(x2.dead) : r.sell.toFixed(0) + "%"}</td></tr>`).join("") || none(10)}<tr class="tot"><td colspan="8">${x.total}</td><td>${fm.money(totVal)}</td><td></td></tr></tbody></table>`;
  }

  if (kind === "returns") {
    title = x2.returns;
    const docs = (await db.stockDocs.where("date").between(lo, hi, true, true).toArray()).filter((d) =>
      (d.kind === "customer_return" || d.kind === "supplier_return") &&
      (f.customerId === undefined || (d.kind === "customer_return" && d.partyId === f.customerId)) &&
      (f.supplierId === undefined || (d.kind === "supplier_return" && d.partyId === f.supplierId)) &&
      (!lineFilter || d.items.some((i) => itemMatch(i.productId)))).sort((a2, b2) => a2.date - b2.date);
    const rows: string[] = []; let cTot = 0, sTot = 0, cred = 0, cashB = 0;
    for (const d of docs) {
      const items = d.items.filter((i) => itemMatch(i.productId));
      const val = lineFilter ? items.reduce((a2, i) => a2 + i.lineTotal, 0) : d.total;
      if (d.kind === "customer_return") cTot += val; else sTot += val;
      if (!lineFilter) { cred += d.appliedToDebt || 0; cashB += d.cashSettlement || 0; }
      rows.push(`<tr><td>${fm.date(d.date)}</td><td>${esc(d.number)}</td><td>${d.kind === "customer_return" ? esc(x.customerRet) : esc(x.supplierRet)}</td><td class="l">${esc(d.partyName || "")}</td><td>${esc(d.refNumber || "")}</td><td class="l">${items.map((i) => esc(`${i.productName} ×${i.quantity}${i.condition === "damaged" ? " (" + x2.cond + ": ✗)" : ""}`)).join("<br>")}</td><td>${fm.money(val)}</td></tr>`);
    }
    kpis = kpi(x.customerRet, fm.moneyC(cTot)) + kpi(x.supplierRet, fm.moneyC(sTot)) + (lineFilter ? "" : kpi(x2.credited, fm.moneyC(cred)) + kpi(x2.cashBack, fm.moneyC(cashB)));
    table = `<table>${th([t.date, x2.docNo, x2.mtype, x2.partyH, t.invoice, t.product, x2.amount])}<tbody>${rows.join("") || none(7)}<tr class="tot"><td colspan="6">${x.total}</td><td>${fm.money(cTot + sTot)}</td></tr></tbody></table>`;
  }

  const html = `${head(s, lang, title, fm.dt(Date.now()))}${filtersLine}<div class="kpis">${kpis}</div>${table}<div class="meta" style="margin-top:8px">${t.generated}: ${fm.dt(Date.now())}</div>`;
  void CSS;
  showInvoicePreview(payload(lang, title, `report-${kind}-${new Date().toISOString().slice(0, 10)}.pdf`, html));
}
