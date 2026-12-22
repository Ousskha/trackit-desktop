import type { Settings, StockDoc, StockDocKind } from "./db";
import type { InvoicePreviewPayload } from "./invoice-preview";
import { showInvoicePreview } from "./invoice-preview";
import {
  buildDocPayload, docEsc as esc, docFdate, docFmoney, docHeadHtml, docLangOf, DOC_DEFAULT_NAME, type DocType,
} from "./invoice";

type L = "ar" | "fr" | "en";

const KIND: Record<StockDocKind, Record<L, string>> = {
  purchase: { ar: "فاتورة شراء مخزون", fr: "Achat de stock", en: "Stock purchase" },
  customer_return: { ar: "مرتجع زبون", fr: "Retour client", en: "Customer return" },
  supplier_return: { ar: "مرتجع مورد", fr: "Retour fournisseur", en: "Supplier return" },
  damaged: { ar: "منتجات تالفة", fr: "Produits endommagés", en: "Damaged goods" },
  expired: { ar: "منتجات منتهية الصلاحية", fr: "Produits périmés", en: "Expired goods" },
  lost: { ar: "ضياع", fr: "Perte", en: "Lost goods" },
  adjustment: { ar: "تسوية مخزون", fr: "Ajustement de stock", en: "Stock adjustment" },
  inventory: { ar: "جرد مخزون", fr: "Inventaire", en: "Inventory count" },
  manual_in: { ar: "زيادة يدوية", fr: "Entrée manuelle", en: "Manual increase" },
  manual_out: { ar: "نقص يدوي", fr: "Sortie manuelle", en: "Manual decrease" },
  exchange: { ar: "استبدال", fr: "Échange", en: "Exchange" },
};
export const stockDocKindLabel = (k: StockDocKind, lang: L) => KIND[k]?.[lang] || KIND[k]?.en || k;

const TX: Record<string, Record<L, string>> = {
  number: { ar: "الرقم", fr: "N°", en: "No." },
  date: { ar: "التاريخ", fr: "Date", en: "Date" },
  product: { ar: "المنتج", fr: "Produit", en: "Product" },
  qty: { ar: "الكمية", fr: "Qté", en: "Qty" },
  unitValue: { ar: "السعر", fr: "Prix", en: "Price" },
  total: { ar: "المجموع", fr: "Total", en: "Total" },
  before: { ar: "قبل", fr: "Avant", en: "Before" },
  after: { ar: "بعد", fr: "Après", en: "After" },
  party: { ar: "الطرف", fr: "Tiers", en: "Party" },
  ref: { ar: "الفاتورة الأصلية", fr: "Facture d'origine", en: "Original invoice" },
  reason: { ar: "السبب", fr: "Motif", en: "Reason" },
  note: { ar: "ملاحظة", fr: "Note", en: "Note" },
  user: { ar: "المستخدم", fr: "Utilisateur", en: "User" },
  applied: { ar: "خُصم من الدين", fr: "Imputé sur la dette", en: "Applied to debt" },
  cash: { ar: "المبلغ المتبقي للتسوية", fr: "Reste à régler", en: "Remaining to settle" },
  damagedNote: { ar: "تالف — لم يرجع للمخزون", fr: "Endommagé — non remis en stock", en: "Damaged — not restocked" },
  counted: { ar: "الكمية المعدودة", fr: "Quantité comptée", en: "Counted qty" },
};
const tx = (k: string, lang: L) => TX[k]?.[lang] || TX[k]?.en || k;

const hasMoney = (k: StockDocKind) => ["purchase", "customer_return", "supplier_return", "exchange"].includes(k);
const COLOR: Partial<Record<StockDocKind, string>> = { purchase: "#6366f1", customer_return: "#10b981", supplier_return: "#f59e0b", damaged: "#ef4444", expired: "#ef4444", lost: "#ef4444" };

function itemRows(d: StockDoc, lang: L, money: boolean, count: boolean) {
  return d.items.map((i, idx) =>
    `<tr><td>${idx + 1}</td><td class="c-prod">${esc(i.productName)}${i.condition === "damaged" ? `<div style="font-size:10px;color:#b91c1c">${tx("damagedNote", lang)}</div>` : ""}</td>` +
    `<td class="c-qty">${i.quantity}${i.unit ? ` ${esc(i.unit)}` : ""}</td>` +
    `<td class="c-qty">${i.stockBefore} → ${i.stockAfter}</td>` +
    (money ? `<td class="c-num">${docFmoney(lang, i.unitValue)}</td><td class="c-num">${docFmoney(lang, i.lineTotal)}</td>` : "") + `</tr>`).join("");
}

function a4Html(d: StockDoc, s: Settings, lang: L) {
  const money = hasMoney(d.kind);
  const count = d.kind === "adjustment" || d.kind === "inventory";
  const meta = `<div class="meta-line"><b>${tx("number", lang)}:</b><span class="num">${esc(d.number)}</span></div>
    <div class="meta-line"><b>${tx("date", lang)}:</b><span class="num">${docFdate(lang, d.date)}</span></div>`;
  const boxes = [
    d.partyName ? `<div class="box"><b>${tx("party", lang)}</b>${esc(d.partyName)}</div>` : "",
    d.refNumber ? `<div class="box"><b>${tx("ref", lang)}</b>${esc(d.refNumber)}</div>` : "",
    d.reason ? `<div class="box"><b>${tx("reason", lang)}</b>${esc(d.reason)}</div>` : "",
    d.userName ? `<div class="box"><b>${tx("user", lang)}</b>${esc(d.userName)}</div>` : "",
  ].join("");
  const head = `<th>#</th><th class="c-prod">${tx("product", lang)}</th><th class="c-qty">${count ? tx("counted", lang) : tx("qty", lang)}</th><th class="c-qty">${tx("before", lang)} → ${tx("after", lang)}</th>` +
    (money ? `<th class="c-num">${tx("unitValue", lang)}</th><th class="c-num">${tx("total", lang)}</th>` : "");
  const totals = money ? `<div class="totals"><table>
    <tr class="grand"><td>${tx("total", lang)}</td><td>${docFmoney(lang, d.total)}</td></tr>
    ${d.appliedToDebt ? `<tr class="paid"><td>${tx("applied", lang)}</td><td>${docFmoney(lang, d.appliedToDebt)}</td></tr>` : ""}
    ${d.cashSettlement ? `<tr class="debt"><td>${tx("cash", lang)}</td><td>${docFmoney(lang, d.cashSettlement)}</td></tr>` : ""}
  </table></div>` : "";
  const note = d.note ? `<div class="footer" style="text-align:start">${tx("note", lang)}: ${esc(d.note)}</div>` : "";
  return `<div class="invoice">
    ${docHeadHtml(s, lang, esc(stockDocKindLabel(d.kind, lang)), COLOR[d.kind] || "#64748b", meta)}
    <div class="info">${boxes}</div>
    <table><thead><tr>${head}</tr></thead><tbody>${itemRows(d, lang, money, count)}</tbody></table>
    ${totals}${note}
    <div class="footer">${esc((s.companyName || "").trim() || DOC_DEFAULT_NAME)}</div>
  </div>`;
}

function ticketHtml(d: StockDoc, s: Settings, lang: L) {
  const money = hasMoney(d.kind);
  const row = (k: string, v: string) => v ? `<div class="row"><b>${tx(k, lang)}:</b><span>${esc(v)}</span></div>` : "";
  const info = `<div class="info"><div class="col">${row("number", d.number)}${row("date", docFdate(lang, d.date))}</div>
    <div class="col">${row("party", d.partyName || "")}${row("ref", d.refNumber || "")}${row("reason", d.reason || "")}</div></div>`;
  const lines = d.items.map((i) =>
    `<tr><td style="text-align:start">${esc(i.productName)}${i.condition === "damaged" ? " ⚠" : ""}</td><td class="num">${i.quantity}</td>${money ? `<td class="num">${docFmoney(lang, i.lineTotal)}</td>` : `<td class="num">${i.stockBefore}→${i.stockAfter}</td>`}</tr>`).join("");
  return `<div class="thermal">
    ${docHeadHtml(s, lang, esc(stockDocKindLabel(d.kind, lang)), COLOR[d.kind] || "#64748b", "", undefined, info)}
    <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr><th style="text-align:start">${tx("product", lang)}</th><th>${tx("qty", lang)}</th><th>${money ? tx("total", lang) : `${tx("before", lang)}→${tx("after", lang)}`}</th></tr></thead><tbody>${lines}</tbody></table>
    ${money ? `<div class="totals"><table><tr class="grand"><td>${tx("total", lang)}</td><td>${docFmoney(lang, d.total)}</td></tr>
      ${d.appliedToDebt ? `<tr class="paid"><td>${tx("applied", lang)}</td><td>${docFmoney(lang, d.appliedToDebt)}</td></tr>` : ""}</table></div>` : ""}
    ${d.note ? `<div class="note">${tx("note", lang)}: ${esc(d.note)}</div>` : ""}
  </div>`;
}

export function stockDocPayload(d: StockDoc, s: Settings, docType: DocType): InvoicePreviewPayload {
  const lang = docLangOf(s) as L;
  const title = `${stockDocKindLabel(d.kind, lang)} ${d.number}`;
  const html = docType === "ticket" || docType === "receipt55" ? ticketHtml(d, s, lang) : a4Html(d, s, lang);
  return buildDocPayload(s, docType, title, `${docType}-${d.number}.pdf`, html);
}

/** Opens the preview (print / download PDF inside it). */
export function previewStockDoc(d: StockDoc, s: Settings, docType: DocType) {
  showInvoicePreview(stockDocPayload(d, s, docType));
}

export function stockDocText(d: StockDoc, s: Settings): string {
  const lang = docLangOf(s) as L;
  const out = [`*${(s.companyName || "").trim() || DOC_DEFAULT_NAME}*`, `*${stockDocKindLabel(d.kind, lang)} ${d.number}*`, `${tx("date", lang)}: ${docFdate(lang, d.date)}`];
  if (d.partyName) out.push(`${tx("party", lang)}: ${d.partyName}`);
  if (d.refNumber) out.push(`${tx("ref", lang)}: ${d.refNumber}`);
  if (d.reason) out.push(`${tx("reason", lang)}: ${d.reason}`);
  out.push("");
  const money = hasMoney(d.kind);
  for (const i of d.items) out.push(`• ${i.productName} × ${i.quantity}${money ? ` = ${docFmoney(lang, i.lineTotal)}` : ` (${i.stockBefore} → ${i.stockAfter})`}`);
  if (money) out.push("", `${tx("total", lang)}: ${docFmoney(lang, d.total)}`);
  if (d.appliedToDebt) out.push(`${tx("applied", lang)}: ${docFmoney(lang, d.appliedToDebt)}`);
  return out.join("\n");
}
