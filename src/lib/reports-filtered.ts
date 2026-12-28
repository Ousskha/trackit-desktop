import { db, lowStockLimit, type PaymentMethod, type PurchaseBatch, type Sale, type Settings } from "./db";
import { showInvoicePreview } from "./invoice-preview";
import { type Lang } from "./i18n";
import { CSS, L, esc, fmt, head, payload, expenseCategoryLabel } from "./reports";
import { returnsImpact } from "./finance";
import { sellingPrice } from "./catalogue/model";

/**
 * Filtered reports. Filters are combinable; every report prints: company name + logo, title,
 * period, the filters used, the detail rows, totals and the generation date.
 * Accounting rules:
 *  - a sale's "paid" already contains later debt payments, so payments are NEVER added on top of sales;
 *  - returns are applied against revenue/profit (customer returns) and purchases (supplier returns);
 *  - "return_credit" settlements are not cash payments.
 */
export type ReportKind = "sales" | "purchases" | "expenses" | "debts" | "profit" | "parties" | "statement" | "performance" | "cash" | "movements" | "stockperf" | "returns" | "payments" | "valuation";
export type ReportFilters = {
  start?: number; end?: number;
  customerId?: number; supplierId?: number; productId?: number;
  category?: string; paymentMethod?: PaymentMethod | "";
  status?: "all" | "paid" | "partial" | "unpaid";
  /** summary = key figures + grouped tables; detailed = every invoice / movement / payment (default). */
  mode?: "summary" | "detailed";
  /** Sort key (depends on the report; unknown keys fall back to the date). */
  sort?: string;
  /** Payments: money received from customers ("in") or paid to suppliers ("out"). */
  direction?: "in" | "out" | "";
  /** Payments: only documents whose number contains this text. */
  invoice?: string;
  /** Valuation: all products, only low stock or only out of stock. */
  stock?: "all" | "low" | "out";
  /** Movements / valuation: print product photos. */
  photos?: boolean;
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

const X3 = {
  ar: { paymentsT: "تقرير الدفعات", valuationT: "تقييم المخزون", received: "مقبوض من الزبناء", paidTo: "مدفوع للموردين", dir: "الاتجاه", dirIn: "قبض", dirOut: "دفع", atInvoice: "عند الفاتورة", creditNote: "أرصدة مرتجعات (ليست نقداً)", remAfter: "المتبقي بعد الدفعة", cost: "سعر الشراء", value: "القيمة", sellP: "سعر البيع", potential: "قيمة البيع المحتملة", lowF: "مخزون منخفض", outF: "نفد المخزون", byCustomer: "حسب الزبون", bySupplier: "حسب المورد", topProducts: "المنتجات الأكثر مبيعاً", topCats: "الفئات الأكثر مبيعاً", topBought: "المنتجات الأكثر شراءً", topBoughtC: "الفئات الأكثر شراءً", byMonth: "حسب الشهر", byType: "حسب النوع", avgInv: "متوسط الفاتورة", creditSales: "مبيعات بالآجل", invCount: "الفواتير", modeL: "الوضع", summaryM: "ملخص", detailedM: "مفصل", sortL: "الترتيب", original: "المبلغ الأصلي", payN: "الدفعات", lastPay: "آخر دفعة", outstanding: "المتبقي", oldest: "أقدم دين", sortRem: "حسب المتبقي", sortOld: "حسب الأقدم", sortInv: "حسب عدد الفواتير", sortDate: "حسب التاريخ", sortTotal: "حسب المبلغ", sortName: "حسب الاسم", receivableH: "ديون الزبناء (لنا)", payableH: "ديون الموردين (علينا)", inQ: "داخل", outQ: "خارج", photo: "الصورة", reason: "السبب", unitCost: "سعر الوحدة", partyH: "الطرف", cashRefund: "استرجاع نقدي", reversal: "تسوية محاسبية", marginP: "الهامش", count: "العدد", discount: "الخصم", expensesH: "المصاريف", returnsH: "المرتجعات", grossH: "الربح الإجمالي", cogs: "تكلفة البضاعة", revenueH: "الإيراد", netH: "الربح الصافي", cancelH: "الفواتير الملغاة (غير محتسبة في المبيعات/المشتريات)", cancelNote: "الإلغاء تسوية محاسبية وليس استرجاعاً نقدياً تلقائياً", stockCorr: "تصحيح المخزون", perUnit: "الكميات حسب الوحدة", lines: "الأسطر", methodsH: "حسب طريقة الدفع" },
  fr: { paymentsT: "Rapport des paiements", valuationT: "Valorisation du stock", received: "Reçu des clients", paidTo: "Payé aux fournisseurs", dir: "Sens", dirIn: "Encaissement", dirOut: "Décaissement", atInvoice: "À la facture", creditNote: "Avoirs de retour (pas de cash)", remAfter: "Reste après paiement", cost: "Prix d'achat", value: "Valeur", sellP: "Prix de vente", potential: "Valeur de vente potentielle", lowF: "Stock bas", outF: "Rupture", byCustomer: "Par client", bySupplier: "Par fournisseur", topProducts: "Produits les plus vendus", topCats: "Catégories les plus vendues", topBought: "Produits les plus achetés", topBoughtC: "Catégories les plus achetées", byMonth: "Par mois", byType: "Par type", avgInv: "Facture moyenne", creditSales: "Ventes à crédit", invCount: "Factures", modeL: "Mode", summaryM: "Résumé", detailedM: "Détaillé", sortL: "Tri", original: "Montant d'origine", payN: "Paiements", lastPay: "Dernier paiement", outstanding: "Reste", oldest: "Dette la plus ancienne", sortRem: "Par solde restant", sortOld: "Par ancienneté", sortInv: "Par nombre de factures", sortDate: "Par date", sortTotal: "Par montant", sortName: "Par nom", receivableH: "Créances clients", payableH: "Dettes fournisseurs", inQ: "Entrée", outQ: "Sortie", photo: "Photo", reason: "Motif", unitCost: "Prix unitaire", partyH: "Tiers", cashRefund: "Remboursement en espèces", reversal: "Régularisation comptable", marginP: "Marge", count: "Nombre", discount: "Remise", expensesH: "Dépenses", returnsH: "Retours", grossH: "Bénéfice brut", cogs: "Coût des marchandises", revenueH: "Chiffre d'affaires", netH: "Bénéfice net", cancelH: "Factures annulées (exclues des ventes/achats)", cancelNote: "L'annulation est une régularisation comptable, pas un remboursement en espèces automatique", stockCorr: "Correction de stock", perUnit: "Quantités par unité", lines: "Lignes", methodsH: "Par mode de paiement" },
  en: { paymentsT: "Payments report", valuationT: "Stock valuation", received: "Received from customers", paidTo: "Paid to suppliers", dir: "Direction", dirIn: "Received", dirOut: "Paid", atInvoice: "At invoice", creditNote: "Return credits (not cash)", remAfter: "Remaining after payment", cost: "Purchase price", value: "Value", sellP: "Selling price", potential: "Potential sales value", lowF: "Low stock", outF: "Out of stock", byCustomer: "By customer", bySupplier: "By supplier", topProducts: "Best-selling products", topCats: "Best-selling categories", topBought: "Most purchased products", topBoughtC: "Most purchased categories", byMonth: "By month", byType: "By type", avgInv: "Average invoice", creditSales: "Credit sales", invCount: "Invoices", modeL: "Mode", summaryM: "Summary", detailedM: "Detailed", sortL: "Sort", original: "Original amount", payN: "Payments", lastPay: "Last payment", outstanding: "Remaining", oldest: "Oldest debt", sortRem: "By remaining balance", sortOld: "By oldest debt", sortInv: "By number of invoices", sortDate: "By date", sortTotal: "By amount", sortName: "By name", receivableH: "Customer receivables", payableH: "Supplier payables", inQ: "In", outQ: "Out", photo: "Photo", reason: "Reason", unitCost: "Unit price", partyH: "Party", cashRefund: "Cash refund", reversal: "Accounting reversal", marginP: "Margin", count: "Count", discount: "Discount", expensesH: "Expenses", returnsH: "Returns", grossH: "Gross profit", cogs: "Cost of goods sold", revenueH: "Revenue", netH: "Net profit", cancelH: "Cancelled invoices (excluded from sales/purchases)", cancelNote: "A cancellation is an accounting reversal, not an automatic cash refund", stockCorr: "Stock correction", perUnit: "Quantities by unit", lines: "Lines", methodsH: "By payment method" },
};
const SUMMARY_TITLE = new Set<ReportKind>(["sales", "purchases", "expenses", "debts", "profit", "movements", "returns", "statement", "payments", "valuation"]);
export const SORTS: Record<ReportKind, string[]> = {
  sales: ["date", "total", "name"], purchases: ["date", "total", "name"], expenses: [], debts: ["remaining", "oldest", "invoices", "name"], profit: [],
  parties: [], statement: [], performance: [], cash: [], movements: ["date", "name"], stockperf: [], returns: [], payments: ["date", "total", "name"], valuation: ["name", "total"],
};

const inRange = (d: number, f: ReportFilters) => (f.start === undefined || d >= f.start) && (f.end === undefined || d <= f.end);
const statusOf = (total: number, paid: number): "paid" | "partial" | "unpaid" => (total - paid <= 0.001 ? "paid" : paid > 0.001 ? "partial" : "unpaid");
const passStatus = (f: ReportFilters, total: number, paid: number) => !f.status || f.status === "all" || statusOf(total, paid) === f.status;

export async function showFilteredReport(s: Settings, lang: Lang, kind: ReportKind, f: ReportFilters) {
  const t = L[lang], x = T[lang], fm = fmt(lang), x3 = X3[lang], summary = f.mode === "summary";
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
  const filtersLine = `<div class="meta" style="margin-bottom:8px"><b>${X3[lang].modeL}:</b> ${f.mode === "summary" ? X3[lang].summaryM : X3[lang].detailedM} · <b>${x.filters}:</b> ${used.length ? esc(used.join(" · ")) : x.none} · <b>${t.period}:</b> ${esc(period)}</div>`;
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
    return out.sort((a, b) => (f.sort === "total" ? b._total - a._total : f.sort === "name" ? (a.customerName || "").localeCompare(b.customerName || "", lang) : a.date - b.date));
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
    return [...groups.values()].filter((g) => passStatus(f, g.total, g.paid)).sort((a, b) => (f.sort === "total" ? b.total - a.total : f.sort === "name" ? (supName.get(a.sup!) || "").localeCompare(supName.get(b.sup!) || "", lang) : a.date - b.date));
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

  /* ---- debts: customer receivables and supplier payables, always separate ---- */
  if (kind === "debts") {
    title = x.debts;
    const wantC = f.supplierId === undefined, wantS = f.customerId === undefined;
    const pass = (total: number, paid: number) => (f.status === "paid" ? passStatus(f, total, paid) : total - paid > 0.001 && passStatus(f, total, paid));
    const payAgg = new Map<string, { n: number; last: number }>();
    for (const p of await db.payments.toArray()) { if (p.kind === "return_credit") continue; const k = `${p.type}:${p.refId}`; const a = payAgg.get(k) || { n: 0, last: 0 }; a.n++; a.last = Math.max(a.last, p.date); payAgg.set(k, a); }
    type DRow = { party: string; date: number; inv: string; total: number; paid: number; n: number; last: number };
    const cRows: DRow[] = !wantC ? [] : (await db.sales.where("date").between(lo, hi, true, true).toArray()).filter((r) => !r.voided && (f.customerId === undefined || r.customerId === f.customerId) && pass(r.total, Math.min(r.paid ?? r.total, r.total)))
      .map((r) => { const a = payAgg.get(`customer:${r.id}`); return { party: r.customerName || t.walkin, date: r.date, inv: r.invoiceNumber || "", total: r.total, paid: Math.min(r.paid ?? r.total, r.total), n: a?.n || 0, last: a?.last || 0 }; });
    const sRows: DRow[] = [];
    if (wantS) {
      const g = new Map<string, DRow & { ids: number[] }>();
      for (const r of (await db.purchases.where("date").between(lo, hi, true, true).toArray()).filter((q) => !q.voided && (f.supplierId === undefined || q.supplierId === f.supplierId))) {
        const k = r.groupId != null ? `g${r.groupId}` : `r${r.id}`;
        const e = g.get(k) || { party: supName.get(r.supplierId!) || "—", date: r.date, inv: r.invoiceNumber || "", total: 0, paid: 0, n: 0, last: 0, ids: [] as number[] };
        e.total += r.total; e.paid += Math.min(r.total, r.paid ?? r.total); e.ids.push(r.id!); g.set(k, e);
      }
      for (const e of g.values()) { for (const id of e.ids) { const a = payAgg.get(`supplier:${id}`); if (a) { e.n += a.n; e.last = Math.max(e.last, a.last); } } if (pass(e.total, e.paid)) sRows.push(e); }
    }
    const parties = (rows: DRow[]) => {
      const m = new Map<string, { name: string; rows: DRow[]; total: number; paid: number; oldest: number }>();
      for (const r of rows) { const e = m.get(r.party) || { name: r.party, rows: [], total: 0, paid: 0, oldest: Infinity }; e.rows.push(r); e.total += r.total; e.paid += r.paid; e.oldest = Math.min(e.oldest, r.date); m.set(r.party, e); }
      const list = [...m.values()]; for (const e of list) e.rows.sort((a, b) => a.date - b.date);
      const sk = f.sort || "remaining";
      return list.sort((a, b) => (sk === "oldest" ? a.oldest - b.oldest : sk === "invoices" ? b.rows.length - a.rows.length : sk === "name" ? a.name.localeCompare(b.name, lang) : (b.total - b.paid) - (a.total - a.paid)));
    };
    const sum = (rows: DRow[]) => rows.reduce((a, r) => a + (r.total - r.paid), 0);
    const sumC = sum(cRows), sumS = sum(sRows);
    kpis = (wantC ? kpi(x.receivable, fm.moneyC(sumC), sumC > 0 ? "good" : "") + kpi(x3.invCount + " (" + x.receivable + ")", fm.qty(cRows.length)) : "") + (wantS ? kpi(x.payable, fm.moneyC(sumS), sumS > 0 ? "bad" : "") + kpi(x3.invCount + " (" + x.payable + ")", fm.qty(sRows.length)) : "") + (wantC && wantS ? kpi(x.balance, fm.moneyC(sumC - sumS)) : "");
    const section = (label: string, rows: DRow[]) => {
      const ps = parties(rows);
      const tot = rows.reduce((a, r) => ({ total: a.total + r.total, paid: a.paid + r.paid }), { total: 0, paid: 0 });
      if (summary) {
        const body = ps.map((e) => `<tr><td class="l">${esc(e.name)}</td><td>${e.rows.length}</td><td>${fm.money(e.total)}</td><td>${fm.money(e.paid)}</td><td class="neg">${fm.money(e.total - e.paid)}</td><td>${fm.date(e.oldest)}</td></tr>`).join("");
        return `<h2>${esc(label)}</h2><table>${th([t.customer + " / " + t.supplier, x3.invCount, x3.original, t.paid, t.remaining, x3.oldest])}<tbody>${body || none(6)}<tr class="tot"><td colspan="2">${x.total}</td><td>${fm.money(tot.total)}</td><td>${fm.money(tot.paid)}</td><td>${fm.money(tot.total - tot.paid)}</td><td></td></tr></tbody></table>`;
      }
      const body = ps.map((e) => `<tr class="sec"><td colspan="7"><b>${esc(e.name)}</b> — ${x3.outstanding}: ${fm.money(e.total - e.paid)}</td></tr>` + e.rows.map((r) => `<tr><td>${fm.date(r.date)}</td><td>${esc(r.inv)}</td><td>${fm.money(r.total)}</td><td>${fm.money(r.paid)}</td><td class="neg">${fm.money(r.total - r.paid)}</td><td>${esc(statusLabel(statusOf(r.total, r.paid)))}</td><td>${r.n ? `${r.n} · ${fm.date(r.last)}` : "—"}</td></tr>`).join("")).join("");
      return `<h2>${esc(label)}</h2><table>${th([t.date, t.invoice, x3.original, t.paid, t.remaining, x.status, x3.payN + " / " + x3.lastPay])}<tbody>${body || none(7)}<tr class="tot"><td colspan="2">${x.total}</td><td>${fm.money(tot.total)}</td><td>${fm.money(tot.paid)}</td><td>${fm.money(tot.total - tot.paid)}</td><td colspan="2"></td></tr></tbody></table>`;
    };
    table = (wantC ? section(x3.receivableH, cRows) : "") + (wantS ? section(x3.payableH, sRows) : "");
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

  const prodUnit = new Map(products.map((p) => [p.id!, (p.unit || "").trim()]));
  const prodImg = new Map(products.map((p) => [p.id!, p.image]));
  const trow = (cells: (string | number)[]) => `<tr>${cells.map((c, i) => `<td${i === 0 ? ' class="l"' : ""}>${c}</td>`).join("")}</tr>`;
  const small = (h: string, heads: string[], rows: string[]) => `<h2>${esc(h)}</h2><table>${th(heads)}<tbody>${rows.join("") || none(heads.length)}</tbody></table>`;
  const photo = (id: number) => (prodImg.get(id) ? `<img src="${esc(prodImg.get(id))}" alt="" style="width:26px;height:26px;object-fit:contain;vertical-align:middle">` : "");

  if (kind === "movements") {
    title = x2.movements;
    const mv = (await db.movements.where("date").between(lo, hi, true, true).toArray()).filter((m) => itemMatch(m.productId))
      .sort((a, b) => (f.sort === "name" ? a.productName.localeCompare(b.productName, lang) || a.date - b.date : a.date - b.date) || (a.id || 0) - (b.id || 0));
    const delta = (m: (typeof mv)[number]) => m.stockAfter - m.stockBefore;
    // quantities are NEVER added across different units: one in/out figure per unit
    const perUnit = new Map<string, { inQ: number; outQ: number }>();
    for (const m of mv) { const u = prodUnit.get(m.productId) || "—"; const e = perUnit.get(u) || { inQ: 0, outQ: 0 }; if (delta(m) > 0) e.inQ += delta(m); else e.outQ -= delta(m); perUnit.set(u, e); }
    kpis = kpi(t.count, fm.qty(mv.length)) + [...perUnit.entries()].slice(0, 4).map(([u, v]) => kpi(`${x3.inQ} / ${x3.outQ} (${u})`, `${fm.qty(v.inQ)} / ${fm.qty(v.outQ)}`)).join("");
    if (summary) {
      const byT = new Map<string, { n: number; inQ: number; outQ: number; unit: string; value: number }>();
      for (const m of mv) { const u = prodUnit.get(m.productId) || "—"; const k = `${m.type}|${u}`; const e = byT.get(k) || { n: 0, inQ: 0, outQ: 0, unit: u, value: 0 }; e.n++; if (delta(m) > 0) e.inQ += delta(m); else e.outQ -= delta(m); e.value += Math.abs(delta(m)) * (m.unitCost || 0); byT.set(k, e); }
      table = small(x3.byType, [x2.mtype, x3.count, x3.inQ, x3.outQ, t.unit, x3.value], [...byT.entries()].map(([k, v]) => trow([esc((t.types as Record<string, string>)[k.split("|")[0]] || k.split("|")[0]), v.n, fm.qty(v.inQ), fm.qty(v.outQ), esc(v.unit), fm.money(v.value)])));
    } else {
      const ph = !!f.photos;
      table = `<table>${th([t.date, ...(ph ? [x3.photo] : []), t.product, t.category, x2.mtype, x3.inQ, x3.outQ, t.unit, x3.unitCost, x3.value, x3.partyH, x2.ref, x3.reason])}<tbody>${mv.map((m) => { const d = delta(m); return `<tr><td>${fm.dt(m.date)}</td>${ph ? `<td>${photo(m.productId)}</td>` : ""}<td class="l">${esc(m.productName)}</td><td>${esc(prodCat.get(m.productId) || "")}</td><td>${esc((t.types as Record<string, string>)[m.type] || m.type)}</td><td>${d > 0 ? fm.qty(d) : ""}</td><td>${d < 0 ? fm.qty(-d) : ""}</td><td>${esc(prodUnit.get(m.productId) || "")}</td><td>${m.unitCost !== undefined ? fm.money(m.unitCost) : ""}</td><td>${m.unitCost !== undefined ? fm.money(Math.abs(d) * m.unitCost) : ""}</td><td>${esc(m.partyName || "")}</td><td>${esc(m.reference || m.docNumber || "")}</td><td class="l">${esc(m.note || "")}</td></tr>`; }).join("") || none(ph ? 13 : 12)}</tbody></table>`;
    }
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
      rows.push(`<tr><td>${fm.date(d.date)}</td><td>${esc(d.number)}</td><td>${d.kind === "customer_return" ? esc(x.customerRet) : esc(x.supplierRet)}</td><td class="l">${esc(d.partyName || "")}</td><td>${esc(d.refNumber || "")}</td><td class="l">${items.map((i) => esc(`${i.productName} ×${i.quantity}${i.condition === "damaged" ? " (" + x2.cond + ": ✗)" : ""}`)).join("<br>")}</td><td class="l">${items.map((i) => `<bdi dir="ltr">${d.kind === "customer_return" ? "+" : "−"}${fm.qty(i.quantity)}</bdi> ${esc(prodUnit.get(i.productId) || "")}`).join("<br>")}</td><td>${fm.money(val)}</td><td>${lineFilter ? "" : fm.money(d.appliedToDebt || 0)}</td><td>${lineFilter ? "" : fm.money(d.cashSettlement || 0)}</td></tr>`);
    }
    kpis = kpi(x.customerRet, fm.moneyC(cTot)) + kpi(x.supplierRet, fm.moneyC(sTot)) + (lineFilter ? "" : kpi(x2.credited, fm.moneyC(cred)) + kpi(x2.cashBack, fm.moneyC(cashB)));
    table = `<table>${th([t.date, x2.docNo, x2.mtype, x2.partyH, t.invoice, t.product, x3.stockCorr, x2.amount, x3.reversal, x3.cashRefund])}<tbody>${rows.join("") || none(10)}<tr class="tot"><td colspan="7">${x.total}</td><td>${fm.money(cTot + sTot)}</td><td>${fm.money(cred)}</td><td>${fm.money(cashB)}</td></tr></tbody></table>`;
    // cancelled invoices: shown here, never counted as normal sales or purchases
    const vs = (await db.sales.toArray()).filter((r) => r.voided && inRange(r.voided.at, f) && (f.customerId === undefined || r.customerId === f.customerId));
    const vp = f.customerId !== undefined ? [] : (await db.purchases.toArray()).filter((r) => r.voided && inRange(r.voided.at, f) && (f.supplierId === undefined || r.supplierId === f.supplierId));
    const vrows = [...vs.map((r) => ({ at: r.voided!.at, kind: x.customersH, no: r.invoiceNumber || "", party: r.customerName || t.walkin, total: Number(r.voided!.original?.total ?? 0), reason: r.voided!.reason })), ...vp.map((r) => ({ at: r.voided!.at, kind: x.suppliersH, no: r.invoiceNumber || "", party: supName.get(r.supplierId!) || "", total: Number(r.voided!.original?.total ?? 0), reason: r.voided!.reason }))].sort((a, b) => a.at - b.at);
    if (vrows.length) table += `<h2>${esc(x3.cancelH)}</h2><div class="meta">${esc(x3.cancelNote)}</div><table>${th([t.date, x2.mtype, t.invoice, x2.partyH, x2.amount, x3.reason])}<tbody>${vrows.map((v) => `<tr><td>${fm.date(v.at)}</td><td>${esc(v.kind)}</td><td>${esc(v.no)}</td><td class="l">${esc(v.party)}</td><td>${fm.money(v.total)}</td><td class="l">${esc(v.reason || "")}</td></tr>`).join("")}</tbody></table>`;
  }

  /* ---- payments: money received and money paid are kept separate ---- */
  if (kind === "payments") {
    title = x3.paymentsT;
    type PR = { date: number; party: string; doc: string; inv: string; amount: number; method: string; dir: "in" | "out"; rem?: number; credit?: boolean };
    const allPay = await db.payments.toArray();
    const allSales = await db.sales.toArray(), allPur = await db.purchases.toArray();
    const saleCust = new Map(allSales.map((r) => [r.id!, r.customerId])), purSup = new Map(allPur.map((r) => [r.id!, r.supplierId]));
    const payBySale = new Map<number, number>(), payByPur = new Map<number, number>();
    for (const p of allPay) { if (p.kind === "return_credit") continue; const m = p.type === "customer" ? payBySale : payByPur; m.set(p.refId, (m.get(p.refId) || 0) + p.amount); }
    const rows: PR[] = [];
    for (const p of allPay) {
      if (!inRange(p.date, f)) continue;
      rows.push({ date: p.date, party: p.partyName || "", doc: p.invoiceNumber || "", inv: p.refInvoiceNumber || "", amount: p.amount, method: p.kind === "return_credit" ? "credit" : p.paymentMethod || "cash", dir: p.type === "customer" ? "in" : "out", rem: p.balanceAfter, credit: p.kind === "return_credit" });
    }
    // money handed over together with the invoice itself (paid minus the later payments, which are listed above)
    for (const sl of allSales) if (!sl.voided && inRange(sl.date, f)) { const init = Math.max(0, (sl.paid ?? sl.total) - (payBySale.get(sl.id!) || 0)); if (init > 0.001) rows.push({ date: sl.date, party: sl.customerName || t.walkin, doc: "", inv: sl.invoiceNumber || "", amount: init, method: sl.paymentMethod || "cash", dir: "in", rem: Math.max(0, sl.total - (sl.paid ?? sl.total)) }); }
    const grp = new Map<string, PR & { ids: number[] }>();
    for (const pu of allPur) if (!pu.voided && inRange(pu.date, f)) {
      const k = pu.groupId != null ? `g${pu.groupId}` : `r${pu.id}`; const e = grp.get(k) || { date: pu.date, party: supName.get(pu.supplierId!) || "", doc: "", inv: pu.invoiceNumber || "", amount: 0, method: pu.paymentMethod || "cash", dir: "out" as const, rem: 0, ids: [] as number[] };
      e.amount += Math.max(0, (pu.paid ?? pu.total) - (payByPur.get(pu.id!) || 0)); e.rem = (e.rem || 0) + Math.max(0, pu.total - (pu.paid ?? pu.total)); e.ids.push(pu.id!); grp.set(k, e);
    }
    for (const e of grp.values()) if (e.amount > 0.001) rows.push(e);
    const partyMatch = (r: PR) => true && r.party !== undefined;
    void partyMatch;
    const keep = rows.filter((r) => {
      if (f.direction && r.dir !== f.direction) return false;
      if (f.paymentMethod && r.method !== f.paymentMethod) return false;
      if (f.invoice && !(r.doc + " " + r.inv).toLowerCase().includes(f.invoice.toLowerCase())) return false;
      if (f.customerId !== undefined && !(r.dir === "in" && custName.get(f.customerId) === r.party)) return false;
      if (f.supplierId !== undefined && !(r.dir === "out" && supName.get(f.supplierId) === r.party)) return false;
      return true;
    });
    void saleCust; void purSup;
    keep.sort((a, b) => (f.sort === "total" ? b.amount - a.amount : f.sort === "name" ? a.party.localeCompare(b.party, lang) || a.date - b.date : a.date - b.date));
    const cash = keep.filter((r) => !r.credit);
    const inSum = cash.filter((r) => r.dir === "in").reduce((a, r) => a + r.amount, 0), outSum = cash.filter((r) => r.dir === "out").reduce((a, r) => a + r.amount, 0);
    const credSum = keep.filter((r) => r.credit).reduce((a, r) => a + r.amount, 0);
    kpis = kpi(x3.received, fm.moneyC(inSum), "good") + kpi(x3.paidTo, fm.moneyC(outSum), "bad") + kpi(x2.net, fm.moneyC(inSum - outSum), inSum - outSum < 0 ? "bad" : "good") + (credSum ? kpi(x3.creditNote, fm.moneyC(credSum)) : "");
    const mLabel = (m: string) => (m === "credit" ? x2.credits : methodLabel(m));
    if (summary) {
      const byM = new Map<string, { inS: number; outS: number; n: number }>();
      const byP = new Map<string, { inS: number; outS: number; n: number }>();
      for (const r of cash) { for (const [m, k] of [[byM, r.method], [byP, r.party || "—"]] as const) { const e = m.get(k) || { inS: 0, outS: 0, n: 0 }; if (r.dir === "in") e.inS += r.amount; else e.outS += r.amount; e.n++; m.set(k, e); } }
      const rowsOf = (m: typeof byM, lab: (k: string) => string) => [...m.entries()].sort((a, b) => b[1].inS + b[1].outS - a[1].inS - a[1].outS).map(([k, v]) => trow([esc(lab(k)), v.n, fm.money(v.inS), fm.money(v.outS)]));
      table = small(x3.methodsH, [x2.method, x3.count, x3.received, x3.paidTo], rowsOf(byM, mLabel)) + small(x3.partyH, [x3.partyH, x3.count, x3.received, x3.paidTo], rowsOf(byP, (k) => k));
    } else {
      const line = (r: PR) => `<tr><td>${fm.dt(r.date)}</td><td class="l">${esc(r.party)}</td><td>${esc(r.doc)}</td><td>${esc(r.inv || (r.doc ? "" : x3.atInvoice))}</td><td>${esc(mLabel(r.method))}</td><td>${r.credit ? esc(x3.creditNote) : r.dir === "in" ? esc(x3.dirIn) : esc(x3.dirOut)}</td><td>${fm.money(r.amount)}</td><td>${r.rem !== undefined ? fm.money(r.rem) : ""}</td></tr>`;
      table = `<table>${th([t.date, x3.partyH, x2.receipt, t.invoice, x2.method, x3.dir, x2.amount, x3.remAfter])}<tbody>${keep.map(line).join("") || none(8)}<tr class="tot"><td colspan="6">${x3.received}</td><td>${fm.money(inSum)}</td><td></td></tr><tr class="tot"><td colspan="6">${x3.paidTo}</td><td>${fm.money(outSum)}</td><td></td></tr></tbody></table>`;
    }
  }

  /* ---- stock valuation: quantities per unit are never summed across units ---- */
  if (kind === "valuation") {
    title = x3.valuationT;
    const lim = (p: (typeof products)[number]) => lowStockLimit(p, s);
    const list = products.filter((p) => itemMatch(p.id!) && (f.stock === "out" ? p.stock <= 0 : f.stock === "low" ? p.stock > 0 && p.stock <= lim(p) : true))
      .map((p) => { const cost = p.lastPurchasePrice ?? p.firstPurchasePrice ?? 0, sell = sellingPrice(p); return { p, cost, sell, value: p.stock * cost, pot: p.stock * sell }; })
      .sort((a, b) => (f.sort === "total" ? b.value - a.value : (a.p.category || "").localeCompare(b.p.category || "", lang) || a.p.name.localeCompare(b.p.name, lang)));
    const totV = list.reduce((a, r) => a + r.value, 0), totP = list.reduce((a, r) => a + r.pot, 0);
    const low = list.filter((r) => r.p.stock > 0 && r.p.stock <= lim(r.p)).length, out = list.filter((r) => r.p.stock <= 0).length;
    kpis = kpi(t.count, fm.qty(list.length)) + kpi(x2.stockVal, fm.moneyC(totV), "good") + kpi(x3.potential, fm.moneyC(totP)) + kpi(x3.lowF, fm.qty(low), low ? "bad" : "") + kpi(x3.outF, fm.qty(out), out ? "bad" : "");
    const units = new Map<string, { n: number; qty: number }>();
    for (const r of list) { const u = (r.p.unit || "").trim() || "—"; const e = units.get(u) || { n: 0, qty: 0 }; e.n++; e.qty += r.p.stock; units.set(u, e); }
    const unitTbl = small(x3.perUnit, [t.unit, x3.count, t.qty], [...units.entries()].map(([u, v]) => trow([esc(u), v.n, fm.qty(v.qty)])));
    if (summary) {
      const byC = new Map<string, { n: number; value: number; pot: number }>();
      for (const r of list) { const k = (r.p.category || "").trim() || "—"; const e = byC.get(k) || { n: 0, value: 0, pot: 0 }; e.n++; e.value += r.value; e.pot += r.pot; byC.set(k, e); }
      table = small(t.category, [t.category, x3.count, x3.value, x3.potential], [...byC.entries()].map(([k, v]) => trow([esc(k), v.n, fm.money(v.value), fm.money(v.pot)]))) + unitTbl;
    } else {
      const ph = !!f.photos;
      table = `<table>${th([...(ph ? [x3.photo] : []), t.product, t.category, t.unit, t.qty, x3.cost, x3.value, x3.sellP, x3.potential])}<tbody>${list.map((r) => `<tr>${ph ? `<td>${photo(r.p.id!)}</td>` : ""}<td class="l">${esc(r.p.name)}</td><td>${esc(r.p.category || "")}</td><td>${esc(r.p.unit || "")}</td><td>${fm.qty(r.p.stock)}</td><td>${fm.money(r.cost)}</td><td>${fm.money(r.value)}</td><td>${r.sell ? fm.money(r.sell) : "—"}</td><td>${r.sell ? fm.money(r.pot) : "—"}</td></tr>`).join("") || none(ph ? 9 : 8)}<tr class="tot"><td colspan="${ph ? 6 : 5}">${x.total}</td><td>${fm.money(totV)}</td><td></td><td>${fm.money(totP)}</td></tr></tbody></table>${unitTbl}`;
    }
  }

  /* ---- summary mode of the invoice-based reports ---- */
  if (kind === "sales") {
    const rows = await loadSales();
    const tot = rows.reduce((a, r) => a + r._total, 0);
    const credit = lineFilter ? 0 : rows.filter((r) => r.total - Math.min(r.paid ?? r.total, r.total) > 0.001).reduce((a, r) => a + r.total, 0);
    kpis += kpi(x3.avgInv, fm.moneyC(rows.length ? tot / rows.length : 0)) + (lineFilter ? "" : kpi(x3.creditSales, fm.moneyC(credit)));
    if (summary) {
      const byC = new Map<string, { n: number; total: number; paid: number }>(), byM = new Map<string, number>();
      const byP = new Map<string, { qty: number; rev: number; unit: string }>(), byCat = new Map<string, number>();
      for (const r of rows) {
        const k = r.customerName || t.walkin; const e = byC.get(k) || { n: 0, total: 0, paid: 0 }; e.n++; e.total += r._total; e.paid += lineFilter ? 0 : Math.min(r.paid ?? r.total, r.total); byC.set(k, e);
        byM.set(r.paymentMethod || "cash", (byM.get(r.paymentMethod || "cash") || 0) + r._total);
        for (const it of r.items || []) { if (!itemMatch(it.productId)) continue; const pe = byP.get(it.productName) || { qty: 0, rev: 0, unit: prodUnit.get(it.productId) || "" }; pe.qty += it.quantity; pe.rev += it.lineTotal; byP.set(it.productName, pe); const ck = prodCat.get(it.productId) || "—"; byCat.set(ck, (byCat.get(ck) || 0) + it.lineTotal); }
      }
      table = small(x3.byCustomer, [t.customer, x3.invCount, t.price, t.paid, t.remaining], [...byC.entries()].sort((a, b) => b[1].total - a[1].total).map(([k, v]) => trow([esc(k), v.n, fm.money(v.total), lineFilter ? "" : fm.money(v.paid), lineFilter ? "" : fm.money(v.total - v.paid)])))
        + small(x3.methodsH, [x2.method, x2.revenue], [...byM.entries()].map(([k, v]) => trow([esc(methodLabel(k)), fm.money(v)])))
        + small(x3.topProducts, [t.product, x2.qty, t.unit, x2.revenue], [...byP.entries()].sort((a, b) => b[1].rev - a[1].rev).slice(0, 10).map(([k, v]) => trow([esc(k), fm.qty(v.qty), esc(v.unit), fm.money(v.rev)])))
        + small(x3.topCats, [t.category, x2.revenue], [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => trow([esc(k), fm.money(v)])));
    }
  }
  if (kind === "purchases") {
    const raw = (await db.purchases.where("date").between(lo, hi, true, true).toArray()).filter((r: PurchaseBatch) => !r.voided && (f.supplierId === undefined || r.supplierId === f.supplierId) && (!f.paymentMethod || r.paymentMethod === f.paymentMethod) && itemMatch(r.productId));
    if (summary) {
      const g = await loadPurchases();
      const bySup = new Map<string, { n: number; total: number; paid: number }>();
      for (const r of g) { const k = supName.get(r.sup!) || "—"; const e = bySup.get(k) || { n: 0, total: 0, paid: 0 }; e.n++; e.total += r.total; e.paid += r.paid; bySup.set(k, e); }
      const byP = new Map<string, { qty: number; total: number; unit: string }>(), byCat = new Map<string, number>();
      for (const r of raw) { const nm = products.find((p) => p.id === r.productId)?.name || String(r.productId); const e = byP.get(nm) || { qty: 0, total: 0, unit: prodUnit.get(r.productId) || "" }; e.qty += r.quantity; e.total += r.total; byP.set(nm, e); const ck = prodCat.get(r.productId) || "—"; byCat.set(ck, (byCat.get(ck) || 0) + r.total); }
      table = small(x3.bySupplier, [t.supplier, x3.invCount, t.price, t.paid, t.remaining], [...bySup.entries()].sort((a, b) => b[1].total - a[1].total).map(([k, v]) => trow([esc(k), v.n, fm.money(v.total), fm.money(v.paid), fm.money(v.total - v.paid)])))
        + small(x3.topBought, [t.product, x2.qty, t.unit, x3.value], [...byP.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 10).map(([k, v]) => trow([esc(k), fm.qty(v.qty), esc(v.unit), fm.money(v.total)])))
        + small(x3.topBoughtC, [t.category, x3.value], [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => trow([esc(k), fm.money(v)])));
    }
  }
  if (kind === "expenses" && summary) {
    const rows = (await db.expenses.where("date").between(lo, hi, true, true).toArray()).filter((e) => (!f.category || e.category === f.category) && (!f.paymentMethod || e.paymentMethod === f.paymentMethod));
    const byC = new Map<string, { n: number; v: number }>(); for (const e of rows) { const k = expenseCategoryLabel(e.category, lang) || "—"; const a = byC.get(k) || { n: 0, v: 0 }; a.n++; a.v += e.amount; byC.set(k, a); }
    table = small(t.category, [t.category, x3.count, t.amount || x2.amount], [...byC.entries()].sort((a, b) => b[1].v - a[1].v).map(([k, v]) => trow([esc(k), v.n, fm.money(v.v)])));
  }
  if (kind === "profit") {
    const rows = await loadSales();
    const revenue = rows.reduce((a, r) => a + r._total, 0), gross = rows.reduce((a, r) => a + r._profit, 0);
    // cost of goods = revenue - gross profit, where each sale line keeps the purchase cost AT THE TIME OF SALE (never today's price)
    const disc = lineFilter ? 0 : rows.reduce((a, r) => a + (r.discount || 0), 0);
    kpis += kpi(x3.cogs, fm.moneyC(revenue - gross)) + (lineFilter ? "" : kpi(x3.discount, fm.moneyC(disc)));
    if (summary) {
      const byM = new Map<string, { n: number; rev: number; pr: number }>();
      for (const r of rows) { const k = new Date(r.date).toISOString().slice(0, 7); const e = byM.get(k) || { n: 0, rev: 0, pr: 0 }; e.n++; e.rev += r._total; e.pr += r._profit; byM.set(k, e); }
      table = small(x3.byMonth, [x3.byMonth, x3.invCount, x3.revenueH, x3.cogs, x3.grossH], [...byM.entries()].sort().map(([k, v]) => trow([k, v.n, fm.money(v.rev), fm.money(v.rev - v.pr), fm.money(v.pr)])));
    }
  }
  if (kind === "returns" && summary) {
    const docs = (await db.stockDocs.where("date").between(lo, hi, true, true).toArray()).filter((d) => (d.kind === "customer_return" || d.kind === "supplier_return") && (f.customerId === undefined || (d.kind === "customer_return" && d.partyId === f.customerId)) && (f.supplierId === undefined || (d.kind === "supplier_return" && d.partyId === f.supplierId)));
    const byP = new Map<string, { n: number; total: number; credit: number; cashB: number; cust: boolean }>();
    for (const d of docs) { const k = `${d.kind}|${d.partyName || "—"}`; const e = byP.get(k) || { n: 0, total: 0, credit: 0, cashB: 0, cust: d.kind === "customer_return" }; e.n++; e.total += d.total; e.credit += d.appliedToDebt || 0; e.cashB += d.cashSettlement || 0; byP.set(k, e); }
    table = small(x3.partyH, [x3.partyH, x2.mtype, x3.count, x2.amount, x3.reversal, x3.cashRefund], [...byP.entries()].map(([k, v]) => trow([esc(k.split("|")[1]), esc(v.cust ? x.customerRet : x.supplierRet), v.n, fm.money(v.total), fm.money(v.credit), fm.money(v.cashB)])));
  }
  if (kind === "statement" && summary) table = "";

  if (summary && SUMMARY_TITLE.has(kind)) title = `${title} — ${x3.summaryM}`;
  const html = `${head(s, lang, title, fm.dt(Date.now()))}${filtersLine}<div class="kpis">${kpis}</div>${table}<div class="meta" style="margin-top:8px">${t.generated}: ${fm.dt(Date.now())}</div>`;
  void CSS;
  showInvoicePreview(payload(lang, title, `report-${kind}${summary ? "-summary" : ""}-${new Date().toISOString().slice(0, 10)}.pdf`, html));
}
