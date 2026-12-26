import { db, type Product, type Settings, type StockMovement } from "./db";
import { showInvoicePreview, type InvoicePreviewPayload } from "./invoice-preview";
import { dirOf, localeOf, type Lang } from "./i18n";
import expensesDict from "../locales/expenses";

/* ------------------------------------------------------------------ */
/* labels (ar / fr / en)                                               */
/* ------------------------------------------------------------------ */
export const L = {
  ar: {
    cur: "د.م.", stockTitle: "تقرير المخزون", periodTitle: "تقرير الفترة", date: "التاريخ", period: "الفترة",
    all: "كل الفترات", n: "#", product: "المنتج", unit: "الوحدة", category: "الفئة", qty: "الكمية",
    cost: "سعر الشراء", p1: "سعر 1 (عادي)", p2: "سعر 2 (جملة)", p3: "سعر 3 (خاص)", value: "قيمة المخزون",
    profit1: "ربح 1", profit2: "ربح 2", profit3: "ربح 3", unitProfit: "ربح/وحدة", total: "المجموع",
    products: "عدد المنتجات", units: "إجمالي الوحدات", costValue: "قيمة المخزون بسعر الشراء",
    saleValue: "قيمة المخزون بسعر البيع", expProfit: "الربح المتوقع من المخزون", at: "عند السعر",
    summary: "الملخص", sales: "المبيعات", revenue: "رقم المبيعات", cogs: "تكلفة البضاعة المباعة", gross: "الربح الإجمالي",
    expenses: "المصاريف", net: "الربح الصافي", purchases: "المشتريات", purchTotal: "إجمالي المشتريات",
    paid: "المدفوع", remaining: "المتبقي", stockIn: "الداخل للمخزون", stockOut: "الخارج من المخزون",
    collected: "دفعات مقبوضة", paidOut: "دفعات مدفوعة", count: "العدد", invoice: "الفاتورة", customer: "الزبون",
    supplier: "المورد", payment: "الدفع", items: "المواد", profit: "الربح", price: "السعر", amount: "المبلغ",
    type: "النوع", before: "قبل", after: "بعد", ref: "المرجع", desc: "الوصف", topProducts: "أكثر المنتجات مبيعاً",
    sold: "المباع", movements: "حركات المخزون", payments: "الدفعات", none: "لا توجد بيانات", page: "صفحة",
    cash: "نقداً", card: "بطاقة", transfer: "تحويل", credit: "آجل", cheque: "شيك", other: "أخرى", walkin: "زبون عابر",
    types: { stock_in: "إضافة مخزون", stock_out: "إخراج", sale: "بيع", purchase: "شراء", customer_return: "مرتجع زبون", supplier_return: "مرتجع مورد", damaged: "تالف", expired: "منتهي الصلاحية", lost: "مفقود", adjustment: "تعديل", inventory: "جرد" } as Record<string, string>,
    cust: "من الزبائن", supp: "للموردين", lowest: "الأقل", generated: "أُنشئ في",
  },
  fr: {
    cur: "DH", stockTitle: "Rapport de stock", periodTitle: "Rapport de période", date: "Date", period: "Période",
    all: "Toute la période", n: "#", product: "Produit", unit: "Unité", category: "Catégorie", qty: "Qté",
    cost: "Prix d'achat", p1: "Prix 1 (normal)", p2: "Prix 2 (gros)", p3: "Prix 3 (spécial)", value: "Valeur du stock",
    profit1: "Bénéfice 1", profit2: "Bénéfice 2", profit3: "Bénéfice 3", unitProfit: "Bénéfice/unité", total: "Total",
    products: "Nombre de produits", units: "Total unités", costValue: "Valeur du stock au prix d'achat",
    saleValue: "Valeur du stock au prix de vente", expProfit: "Bénéfice prévu sur ce stock", at: "au prix",
    summary: "Résumé", sales: "Ventes", revenue: "Chiffre de ventes", cogs: "Coût des marchandises vendues", gross: "Marge brute",
    expenses: "Dépenses", net: "Bénéfice net", purchases: "Achats", purchTotal: "Total des achats",
    paid: "Payé", remaining: "Reste", stockIn: "Entrées en stock", stockOut: "Sorties de stock",
    collected: "Paiements encaissés", paidOut: "Paiements versés", count: "Nombre", invoice: "Facture", customer: "Client",
    supplier: "Fournisseur", payment: "Paiement", items: "Articles", profit: "Bénéfice", price: "Prix", amount: "Montant",
    type: "Type", before: "Avant", after: "Après", ref: "Référence", desc: "Description", topProducts: "Produits les plus vendus",
    sold: "Vendu", movements: "Mouvements de stock", payments: "Paiements", none: "Aucune donnée", page: "Page",
    cash: "Espèces", card: "Carte", transfer: "Virement", credit: "Crédit", cheque: "Chèque", other: "Autre", walkin: "Client de passage",
    types: { stock_in: "Entrée de stock", stock_out: "Sortie", sale: "Vente", purchase: "Achat", customer_return: "Retour client", supplier_return: "Retour fournisseur", damaged: "Endommagé", expired: "Expiré", lost: "Perdu", adjustment: "Ajustement", inventory: "Inventaire" } as Record<string, string>,
    cust: "des clients", supp: "aux fournisseurs", lowest: "Plus bas", generated: "Généré le",
  },
  en: {
    cur: "DH", stockTitle: "Stock report", periodTitle: "Period report", date: "Date", period: "Period",
    all: "All time", n: "#", product: "Product", unit: "Unit", category: "Category", qty: "Qty",
    cost: "Purchase price", p1: "Price 1 (normal)", p2: "Price 2 (wholesale)", p3: "Price 3 (special)", value: "Stock value",
    profit1: "Profit 1", profit2: "Profit 2", profit3: "Profit 3", unitProfit: "Profit/unit", total: "Total",
    products: "Products", units: "Total units", costValue: "Stock value at purchase price",
    saleValue: "Stock value at sale price", expProfit: "Expected profit of this stock", at: "at price",
    summary: "Summary", sales: "Sales", revenue: "Sales revenue", cogs: "Cost of goods sold", gross: "Gross profit",
    expenses: "Expenses", net: "Net profit", purchases: "Purchases", purchTotal: "Total purchases",
    paid: "Paid", remaining: "Remaining", stockIn: "Stock added", stockOut: "Stock removed",
    collected: "Payments received", paidOut: "Payments made", count: "Count", invoice: "Invoice", customer: "Customer",
    supplier: "Supplier", payment: "Payment", items: "Items", profit: "Profit", price: "Price", amount: "Amount",
    type: "Type", before: "Before", after: "After", ref: "Reference", desc: "Description", topProducts: "Top selling products",
    sold: "Sold", movements: "Stock movements", payments: "Payments", none: "No data", page: "Page",
    cash: "Cash", card: "Card", transfer: "Transfer", credit: "Credit", cheque: "Cheque", other: "Other", walkin: "Walk-in customer",
    types: { stock_in: "Stock in", stock_out: "Stock out", sale: "Sale", purchase: "Purchase", customer_return: "Customer return", supplier_return: "Supplier return", damaged: "Damaged", expired: "Expired", lost: "Lost", adjustment: "Adjustment", inventory: "Inventory count" } as Record<string, string>,
    cust: "from customers", supp: "to suppliers", lowest: "Lowest", generated: "Generated",
  },
};

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function fmt(lang: Lang) {
  const loc = localeOf(lang);
  const cur = L[lang].cur;
  const num = (n: number, d = 2) =>
    (Number.isFinite(n) ? n : 0).toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
  return {
    money: (n: number) => num(n, 2),
    moneyC: (n: number) => `${num(n, 2)} ${cur}`,
    qty: (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString(loc, { maximumFractionDigits: 3 }),
    date: (ts: number) => new Date(ts).toLocaleDateString(loc, { year: "numeric", month: "2-digit", day: "2-digit" }),
    // LTR isolate (U+2066…U+2069) keeps "26/12/26, 09:27" in reading order inside RTL text.
    dt: (ts: number) =>
      `\u2066${new Date(ts).toLocaleString(loc, { year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}\u2069`,
  };
}

export const CSS = `
 body{font-family:'Cairo','Segoe UI',Tahoma,Arial,sans-serif;color:#18213e;font-size:9.5px;line-height:1.35;margin:0;padding:10mm 8mm}
 h1{font-size:19px;margin:0;color:#18213e}
 h2{font-size:12.5px;margin:0;padding:5px 8px;background:#18213e;color:#fff;border-radius:3px}
 .top{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:2px solid #18213e;padding-bottom:8px;margin-bottom:10px}
 .top img{height:46px;max-width:90px;object-fit:contain}
 .meta{font-size:10px;color:#555}
 .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0 12px}
 .kpi{border:1px solid #d5d9e6;border-radius:5px;padding:6px 8px;background:#f6f7fb}
 .kpi b{display:block;font-size:12.5px;margin-top:2px}
 .kpi.good b{color:#0a7a3d}.kpi.bad b{color:#b3261e}
 table{width:100%;border-collapse:collapse;margin:0 0 4px;table-layout:fixed}
 td{overflow-wrap:anywhere}
 th{background:#e8ebf4;font-weight:700;text-align:center;padding:4px 3px;border:1px solid #cfd4e4;font-size:9px}
 td{padding:3px 3px;border:1px solid #e0e3ee;text-align:center;font-variant-numeric:tabular-nums}
 td.l,th.l{text-align:start}
 tr:nth-child(even) td{background:#fafbfd}
 tr.tot td{background:#18213e!important;color:#fff;font-weight:700}
 tr.sec td{background:#fff!important;border:0;padding:12px 0 3px;text-align:start}
 tr.hd td{background:#e8ebf4!important;font-weight:700;font-size:9px}
 .neg{color:#b3261e}.pos{color:#0a7a3d}
 tr{page-break-inside:avoid}
`;

export function head(s: Settings, lang: Lang, title: string, sub: string) {
  const logo = s.logo ? `<img src="${s.logo}" alt=""/>` : "";
  return `<div class="top"><div><h1>${esc(title)}</h1><div class="meta">${esc(s.companyName || "Trackit")} · ${esc(sub)}</div></div>${logo}</div>`;
}

export function payload(lang: Lang, title: string, filename: string, html: string): InvoicePreviewPayload {
  return { title, html: `<style>${CSS}</style>${html}`, widthMm: 210, heightMm: 297, filename, dir: dirOf(lang), lang };
}

/* ------------------------------------------------------------------ */
/* stock report                                                        */
/* ------------------------------------------------------------------ */
export async function showStockReport(s: Settings, lang: Lang) {
  const t = L[lang];
  const f = fmt(lang);
  const products: Product[] = await db.products.toArray();
  products.sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));
  let units = 0, costV = 0, v1 = 0, v2 = 0, v3 = 0;
  const rows = products
    .map((p, i) => {
      const base = p.lastPurchasePrice ?? p.firstPurchasePrice ?? 0;
      const q = p.stock || 0;
      const m1 = p.marginNormal || 0, m2 = p.marginWholesale || 0, m3 = p.marginSpecial || 0;
      units += q; costV += q * base; v1 += q * (base + m1); v2 += q * (base + m2); v3 += q * (base + m3);
      return `<tr><td>${i + 1}</td><td class="l">${esc(p.name)}</td><td>${esc(p.unit || "")}</td><td class="l">${esc(p.category || "")}</td>
      <td>${f.qty(q)}</td><td>${f.money(base)}</td><td>${f.money(base + m1)}</td><td>${f.money(base + m2)}</td><td>${f.money(base + m3)}</td>
      <td>${f.money(q * base)}</td><td class="${m1 < 0 ? "neg" : "pos"}">${f.money(q * m1)}</td><td>${f.money(q * m2)}</td><td>${f.money(q * m3)}</td></tr>`;
    })
    .join("");
  const kpi = (l: string, v: string, c = "") => `<div class="kpi ${c}">${esc(l)}<b>${v}</b></div>`;
  const html = `${head(s, lang, t.stockTitle, f.dt(Date.now()))}
  <div class="kpis">
   ${kpi(t.products, f.qty(products.length))}${kpi(t.units, f.qty(units))}${kpi(t.costValue, f.moneyC(costV))}
   ${kpi(`${t.saleValue} (${t.p1})`, f.moneyC(v1))}${kpi(`${t.saleValue} (${t.p2})`, f.moneyC(v2))}${kpi(`${t.saleValue} (${t.p3})`, f.moneyC(v3))}
   ${kpi(`${t.expProfit} · 1`, f.moneyC(v1 - costV), "good")}${kpi(`${t.expProfit} · 2`, f.moneyC(v2 - costV), "good")}${kpi(`${t.expProfit} · 3`, f.moneyC(v3 - costV), "good")}
  </div>
  <table><colgroup><col style="width:4%"><col style="width:17%"><col style="width:5%"><col style="width:9%"><col style="width:5%"><col style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:7%"><col style="width:8%"><col style="width:8%"><col style="width:8%"><col style="width:8%"></colgroup><thead><tr><th>${t.n}</th><th class="l">${t.product}</th><th>${t.unit}</th><th class="l">${t.category}</th><th>${t.qty}</th><th>${t.cost}</th>
  <th>${t.p1}</th><th>${t.p2}</th><th>${t.p3}</th><th>${t.value}</th><th>${t.profit1}</th><th>${t.profit2}</th><th>${t.profit3}</th></tr></thead>
  <tbody>${rows}<tr class="tot"><td colspan="4">${t.total}</td><td>${f.qty(units)}</td><td></td><td></td><td></td><td></td><td>${f.money(costV)}</td><td>${f.money(v1 - costV)}</td><td>${f.money(v2 - costV)}</td><td>${f.money(v3 - costV)}</td></tr></tbody></table>`;
  showInvoicePreview(payload(lang, t.stockTitle, `stock-report-${new Date().toISOString().slice(0, 10)}.pdf`, html));
}

/* ------------------------------------------------------------------ */
/* period report                                                       */
/* ------------------------------------------------------------------ */
export async function showPeriodReport(s: Settings, lang: Lang, start?: number, end?: number) {
  const t = L[lang];
  const f = fmt(lang);
  const lo = start ?? 0;
  const hi = end ?? 8.64e15;
  const between = (table: any) => table.where("date").between(lo, hi, true, true).toArray();
  const [sales, purchases, expenses, movements, payments] = await Promise.all([
    between(db.sales), between(db.purchases), between(db.expenses), between(db.movements), between(db.payments),
  ]);
  const byDate = (a: any, b: any) => a.date - b.date;
  [sales, purchases, expenses, movements, payments].forEach((x: any[]) => x.sort(byDate));

  const pmLabel = (m?: string) => (m && (t as any)[m]) || m || "";
  const revenue = sales.reduce((a: number, x: any) => a + (x.total || 0), 0);
  const profit = sales.reduce((a: number, x: any) => a + (x.profit || 0), 0);
  const salesPaid = sales.reduce((a: number, x: any) => a + (x.paid ?? x.total ?? 0), 0);
  const expTotal = expenses.reduce((a: number, x: any) => a + (x.amount || 0), 0);
  const purchTotal = purchases.reduce((a: number, x: any) => a + (x.total || 0), 0);
  const purchPaid = purchases.reduce((a: number, x: any) => a + (x.paid ?? x.total ?? 0), 0);
  const inQty = movements.filter((m: StockMovement) => m.stockAfter > m.stockBefore).reduce((a: number, m: StockMovement) => a + (m.stockAfter - m.stockBefore), 0);
  const outQty = movements.filter((m: StockMovement) => m.stockAfter < m.stockBefore).reduce((a: number, m: StockMovement) => a + (m.stockBefore - m.stockAfter), 0);
  const realPayments = payments.filter((p: any) => p.kind !== "return_credit"); // return credits move no cash
  const payIn = realPayments.filter((p: any) => p.type === "customer").reduce((a: number, p: any) => a + p.amount, 0);
  const payOut = realPayments.filter((p: any) => p.type === "supplier").reduce((a: number, p: any) => a + p.amount, 0);

  // purchases are grouped by invoice (groupId) so one invoice = one row
  const groups = new Map<string, any>();
  for (const p of purchases) {
    const k = p.groupId || p.invoiceNumber || `x${p.id}`;
    const g = groups.get(k);
    if (g) { g.total += p.total || 0; g.paid += p.paid ?? p.total ?? 0; g.qty += p.quantity || 0; g.n++; }
    else groups.set(k, { date: p.date, inv: p.invoiceNumber || "", sup: p.supplierId, total: p.total || 0, paid: p.paid ?? p.total ?? 0, qty: p.quantity || 0, n: 1, pm: p.paymentMethod });
  }
  const [custs, supps] = await Promise.all([db.customers.toArray(), db.suppliers.toArray()]);
  const supName = new Map(supps.map((x) => [x.id, x.name]));
  void custs;

  // best sellers
  const top = new Map<string, { q: number; t: number; p: number }>();
  for (const sl of sales) for (const it of sl.items || []) {
    const r = top.get(it.productName) || { q: 0, t: 0, p: 0 };
    r.q += it.quantity; r.t += it.lineTotal; r.p += it.lineProfit; top.set(it.productName, r);
  }
  const topRows = [...top.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, 25);

  const kpi = (l: string, v: string, c = "") => `<div class="kpi ${c}">${esc(l)}<b>${v}</b></div>`;
  const sec = (title: string, cols: number) => `<tr class="sec"><td colspan="${cols}"><h2>${esc(title)}</h2></td></tr>`;
  const hd = (cells: string[]) => `<tr class="hd">${cells.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`;
  const empty = (cols: number) => `<tr><td colspan="${cols}">${t.none}</td></tr>`;
  const C = 9;

  let body = "";
  body += sec(`${t.sales} (${sales.length})`, C) + hd([t.date, t.invoice, t.customer, t.payment, t.items, t.price, t.paid, t.remaining, t.profit]);
  body += sales.map((x: any) => {
    const paid = x.paid ?? x.total ?? 0;
    const rem = x.remaining ?? Math.max(0, (x.total || 0) - paid);
    const items = (x.items || []).map((i: any) => `${esc(i.productName)} ×${f.qty(i.quantity)}`).join("، ");
    return `<tr><td>${f.dt(x.date)}</td><td>${esc(x.invoiceNumber || "")}</td><td class="l">${esc(x.customerName || t.walkin)}</td><td>${esc(pmLabel(x.paymentMethod))}</td><td class="l">${items}</td><td>${f.money(x.total || 0)}</td><td>${f.money(paid)}</td><td class="${rem > 0 ? "neg" : ""}">${f.money(rem)}</td><td>${f.money(x.profit || 0)}</td></tr>`;
  }).join("") || empty(C);
  if (sales.length) body += `<tr class="tot"><td colspan="5">${t.total}</td><td>${f.money(revenue)}</td><td>${f.money(salesPaid)}</td><td>${f.money(revenue - salesPaid)}</td><td>${f.money(profit)}</td></tr>`;

  body += sec(t.topProducts, C) + hd([t.n, t.product, "", "", "", t.sold, t.price, "", t.profit]);
  body += topRows.map(([n, r], i) => `<tr><td>${i + 1}</td><td class="l" colspan="4">${esc(n)}</td><td>${f.qty(r.q)}</td><td>${f.money(r.t)}</td><td></td><td>${f.money(r.p)}</td></tr>`).join("") || empty(C);

  body += sec(`${t.purchases} (${groups.size})`, C) + hd([t.date, t.invoice, t.supplier, t.payment, t.items, t.qty, t.price, t.paid, t.remaining]);
  body += [...groups.values()].map((g) => `<tr><td>${f.dt(g.date)}</td><td>${esc(g.inv)}</td><td class="l">${esc(supName.get(g.sup) || "")}</td><td>${esc(pmLabel(g.pm))}</td><td>${g.n}</td><td>${f.qty(g.qty)}</td><td>${f.money(g.total)}</td><td>${f.money(g.paid)}</td><td class="${g.total - g.paid > 0 ? "neg" : ""}">${f.money(Math.max(0, g.total - g.paid))}</td></tr>`).join("") || empty(C);
  if (groups.size) body += `<tr class="tot"><td colspan="6">${t.total}</td><td>${f.money(purchTotal)}</td><td>${f.money(purchPaid)}</td><td>${f.money(Math.max(0, purchTotal - purchPaid))}</td></tr>`;

  body += sec(`${t.movements} (${movements.length})`, C) + hd([t.date, t.type, t.product, "", t.qty, t.before, t.after, t.cost, t.ref]);
  body += movements.map((m: StockMovement) => `<tr><td>${f.dt(m.date)}</td><td>${esc(t.types[m.type] || m.type)}</td><td class="l" colspan="2">${esc(m.productName)}</td><td>${f.qty(Math.abs(m.quantity))}</td><td>${f.qty(m.stockBefore)}</td><td>${f.qty(m.stockAfter)}</td><td>${m.unitCost != null ? f.money(m.unitCost) : ""}</td><td>${esc(m.reference || m.partyName || "")}</td></tr>`).join("") || empty(C);

  body += sec(`${t.expenses} (${expenses.length})`, C) + hd([t.date, t.desc, "", t.category, "", "", "", t.payment, t.amount]);
  body += expenses.map((e: any) => `<tr><td>${f.date(e.date)}</td><td class="l" colspan="2">${esc(e.description)}</td><td>${esc(expenseCategoryLabel(e.category, lang))}</td><td colspan="3"></td><td>${esc(pmLabel(e.paymentMethod))}</td><td>${f.money(e.amount)}</td></tr>`).join("") || empty(C);
  if (expenses.length) body += `<tr class="tot"><td colspan="8">${t.total}</td><td>${f.money(expTotal)}</td></tr>`;

  body += sec(`${t.payments} (${payments.length})`, C) + hd([t.date, t.type, t.invoice, t.customer + " / " + t.supplier, "", "", "", t.payment, t.amount]);
  body += payments.map((p: any) => `<tr><td>${f.dt(p.date)}</td><td>${p.type === "customer" ? t.cust : t.supp}</td><td>${esc(p.refInvoiceNumber || p.invoiceNumber || "")}</td><td class="l" colspan="4">${esc(p.partyName || "")}</td><td>${esc("")}</td><td>${f.money(p.amount)}</td></tr>`).join("") || empty(C);

  const label = start === undefined && end === undefined ? t.all : `${start !== undefined ? f.date(start) : "…"} → ${end !== undefined ? f.date(end) : "…"}`;
  const net = profit - expTotal;
  const html = `${head(s, lang, t.periodTitle, label)}
  <div class="kpis">
   ${kpi(t.revenue, f.moneyC(revenue))}${kpi(t.cogs, f.moneyC(revenue - profit))}${kpi(t.gross, f.moneyC(profit), "good")}
   ${kpi(t.expenses, f.moneyC(expTotal))}${kpi(t.net, f.moneyC(net), net < 0 ? "bad" : "good")}${kpi(`${t.sales} · ${t.remaining}`, f.moneyC(revenue - salesPaid), revenue - salesPaid > 0 ? "bad" : "")}
   ${kpi(t.purchTotal, f.moneyC(purchTotal))}${kpi(`${t.purchases} · ${t.remaining}`, f.moneyC(Math.max(0, purchTotal - purchPaid)))}${kpi(t.count + " " + t.sales, f.qty(sales.length))}
   ${kpi(t.stockIn, f.qty(inQty))}${kpi(t.stockOut, f.qty(outQty))}${kpi(`${t.collected} / ${t.paidOut}`, `${f.money(payIn)} / ${f.money(payOut)}`)}
  </div><table><colgroup><col style="width:12%"><col style="width:9%"><col style="width:14%"><col style="width:9%"><col style="width:26%"><col style="width:9%"><col style="width:7%"><col style="width:7%"><col style="width:7%"></colgroup><tbody>${body}</tbody></table>`;
  showInvoicePreview(payload(lang, t.periodTitle, `period-report-${new Date().toISOString().slice(0, 10)}.pdf`, html));
}

/**
 * Expense categories are stored as the label the user saw when typing the expense. For the built-in
 * categories, show the label in the CURRENT language (the stored value is never changed); custom
 * categories are shown exactly as typed.
 */
export function expenseCategoryLabel(stored: string | undefined, lang: Lang): string {
  const v = (stored || "").trim();
  if (!v) return "";
  for (const key of Object.keys(expensesDict.ar)) {
    if (!key.startsWith("cat") || key === "category") continue;
    for (const l of ["ar", "fr", "en"] as const) if (expensesDict[l]?.[key] === v) return expensesDict[lang]?.[key] ?? v;
  }
  return v;
}
