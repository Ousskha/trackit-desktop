import type { Sale, Settings, PaymentMethod } from "./db";
import { showInvoicePreview, type InvoicePreviewPayload } from "./invoice-preview";
import { dirOf, localeOf, tDoc, type Lang } from "./i18n";
import { getDocFieldPrefs, type DocFieldPrefs } from "./doc-fields";
import { db } from "./db";

/** Document type chosen per operation: ticket = 80mm roll, invoice = A4, a5 = A5 sheet, receipt55 = 55mm roll. */
export type DocType = "ticket" | "invoice" | "a5" | "receipt55";

/* legacy aliases still used by some call sites */
export type InvoiceFormat = "a4" | "thermal";
export type InvoiceKind = "receipt" | "invoice";

export function docTypeOf(format: InvoiceFormat): DocType {
  return format === "thermal" ? "ticket" : "invoice";
}

function langOf(s: Settings): Lang {
  return (s.language as Lang) || "ar";
}

function fdate(_lang: Lang, ts: number) {
  const d = new Date(ts);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`;
}

function fmoney(lang: Lang, value: number) {
  const amount = (value || 0).toLocaleString(localeOf(lang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${amount} ${lang === "ar" ? "د.م." : "DH"}`;
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] as string));

function pmLabel(lang: Lang, pm?: PaymentMethod): string {
  if (!pm) return "";
  return tDoc(lang, pm === "cash" ? "cash" : pm === "cheque" ? "cheque" : "transfer");
}

/* =============== A4 CSS =============== */
function a4Css(dir: "rtl" | "ltr") {
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  return `
  .invoice { background:#fff; color:#111; direction:${dir}; }
  .head { border-bottom:3px solid #10b981; padding-bottom:14px; }
  .head .brand { min-height:104px; display:flex; flex-direction:column; justify-content:center; align-items:center; margin-bottom:12px; text-align:center; }
  .head img.logo { width:110px; height:72px; object-fit:contain; background:#fff; }
  .head h1 { margin:6px 0 0; font-size:22px; font-weight:800; color:#111; }
  .head .details { display:flex; justify-content:flex-start; direction:${dir}; }
  .head .cmeta { font-size:11.5px; color:#64748b; line-height:1.7; white-space:pre-line; }
  .head .meta-line span { unicode-bidi:isolate; font-variant-numeric:tabular-nums; }
  .head .meta-line .num { direction:ltr; unicode-bidi:isolate; }
  .head .meta { direction:${dir}; text-align:${start}; font-size:12px; color:#444; line-height:1.8; min-width:240px; }
  .head .meta-line { display:flex; gap:6px; justify-content:flex-start; align-items:baseline; }
  .head .meta-line b { color:#64748b; font-weight:600; }
  .badge { display:inline-block; background:#10b981; color:#fff; font-weight:700; font-size:12px; padding:4px 12px; border-radius:999px; margin-bottom:6px; }
  .info { display:flex; justify-content:space-between; margin:18px 0; font-size:13px; gap:14px; flex-wrap:wrap; direction:${dir}; }
  .info .box { background:#f1f5f9; padding:12px 14px; border-radius:10px; min-width:200px; flex:1; color:#111; text-align:${start}; }
  .info .box b { display:block; color:#64748b; font-size:11px; font-weight:600; margin-bottom:4px; }
  table { width:100%; border-collapse:collapse; margin-top:8px; font-size:13px; color:#111; direction:${dir}; }
  thead th { background:#0f172a; color:#fff; padding:9px 8px; text-align:${start}; font-weight:700; }
  thead th.c-qty, tbody td.c-qty { text-align:center; }
  thead th.c-num, tbody td.c-num { text-align:${end}; }
  tbody td { padding:9px 8px; border-bottom:1px solid #e5e7eb; color:#111; text-align:${start}; }
  tbody td.c-num, tbody td.c-qty { font-variant-numeric:tabular-nums; white-space:nowrap; }
  tbody td.c-prod { font-weight:600; }
  tbody tr { break-inside:avoid; page-break-inside:avoid; }
  thead { display:table-header-group; }
  tbody tr:nth-child(even) td { background:#fafafa; }
  .totals { margin-top:18px; display:flex; justify-content:${dir === "rtl" ? "flex-start" : "flex-end"}; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
  .totals table { width:330px; }
  .totals td { padding:8px 10px; font-size:14px; text-align:${start}; }
  .totals td:last-child { text-align:${end}; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .totals .grand td { background:#10b981; color:#fff; font-weight:800; font-size:16px; }
  .totals .debt td { color:#b91c1c; font-weight:700; }
  .totals .paid td { color:#059669; font-weight:700; }
  .stamp { margin-top:14px; text-align:center; break-inside:avoid; page-break-inside:avoid; }
  .stamp span { display:inline-block; border:2.5px solid #111; border-radius:6px; padding:6px 22px; font-weight:800; font-size:15px; letter-spacing:0; text-transform:uppercase; }
  .stamp.ok span { border-color:#059669; color:#059669; }
  .stamp.part span { border-color:#d97706; color:#d97706; }
  .stamp.no span { border-color:#b91c1c; color:#b91c1c; }
  .footer { margin-top:26px; padding-top:14px; border-top:1px dashed #cbd5e1; font-size:12px; color:#64748b; text-align:center; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
`;
}

/* =============== Thermal 80mm CSS — exact replication of the reference receipt =============== */
function thermalCss(dir: "rtl" | "ltr") {
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  return `
  html,body { font-family:'Cairo','Tajawal',sans-serif; font-size:12px; color:#111 !important; background:#fff !important; }
  .thermal { background:#fff; color:#111; direction:${dir}; padding:3mm 2mm; }
  .thermal .head .brand { display:flex; flex-direction:column; justify-content:center; align-items:center; margin-bottom:2px; text-align:center; }
  .thermal .head img.logo { width:110px; height:70px; object-fit:contain; background:#fff; }
  .thermal .head h1 { margin:2px 0 0; font-size:17px; font-weight:800; color:#111; }
  .thermal .head .details { display:flex; justify-content:flex-start; direction:${dir}; }
  .thermal .head .cmeta { font-size:10px; color:#64748b; line-height:1.6; white-space:pre-line; }
  .thermal .head .meta-line span { unicode-bidi:isolate; font-variant-numeric:tabular-nums; }
  .thermal .head .meta-line .num { direction:ltr; unicode-bidi:isolate; }
  .thermal .head .meta { direction:${dir}; text-align:${start}; font-size:11px; color:#444; line-height:1.7; }
  .thermal .head .meta-line { display:flex; gap:6px; justify-content:flex-start; align-items:baseline; }
  .thermal .head .meta-line b { color:#64748b; font-weight:600; }
  .thermal .badge { display:inline-block; background:#10b981; color:#fff; font-weight:700; font-size:11px; padding:3px 12px; border-radius:999px; margin-bottom:5px; }
  .thermal .head { border-bottom:3px solid #10b981; padding-bottom:4px; }
  .thermal .info { display:flex; gap:10px; margin:4px 0 0; font-size:11px; color:#111; line-height:1.6; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:6px 8px; direction:${dir}; }
  .thermal .info .col { flex:1; min-width:0; }
  .thermal .info .row { display:flex; gap:6px; align-items:baseline; margin:2px 0; }
  .thermal .info b { color:#64748b; font-weight:600; white-space:nowrap; }
  .thermal .info .num { direction:ltr; unicode-bidi:isolate; font-variant-numeric:tabular-nums; }
  .thermal table { width:100%; border-collapse:collapse; margin-top:6px; font-size:11px; color:#111; direction:${dir}; }
  .thermal thead th { background:#0f172a; color:#fff; padding:6px 5px; text-align:${start}; font-weight:700; }
  .thermal thead th.c-qty, .thermal tbody td.c-qty { text-align:center; }
  .thermal thead th.c-num, .thermal tbody td.c-num { text-align:${end}; }
  .thermal tbody td { padding:6px 5px; border-bottom:1px solid #e5e7eb; color:#111; text-align:${start}; vertical-align:top; }
  .thermal tbody td.c-num, .thermal tbody td.c-qty { font-variant-numeric:tabular-nums; white-space:nowrap; }
  .thermal tbody td.c-prod { font-weight:600; }
  .thermal tbody tr { break-inside:avoid; page-break-inside:avoid; }
  .thermal thead { display:table-header-group; }
  .thermal tbody tr:nth-child(even) td { background:#fafafa; }
  .thermal .totals { margin-top:12px; display:flex; justify-content:${dir === "rtl" ? "flex-start" : "flex-end"}; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
  .thermal .totals table { width:230px; margin-top:0; }
  .thermal .totals td { padding:6px 8px; font-size:12px; text-align:${start}; border-bottom:none; }
  .thermal .totals td:last-child { text-align:${end}; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .thermal .totals .grand td { background:#10b981; color:#fff; font-weight:800; font-size:14px; }
  .thermal .totals .debt td { color:#b91c1c; font-weight:700; }
  .thermal .totals .paid td { color:#059669; font-weight:700; }
  .thermal .stamp { margin-top:10px; text-align:center; break-inside:avoid; page-break-inside:avoid; }
  .thermal .stamp span { display:inline-block; border:2px solid #111; border-radius:5px; padding:4px 18px; font-weight:800; font-size:13px; letter-spacing:0; text-transform:uppercase; }
  .thermal .stamp.ok span { border-color:#059669; color:#059669; }
  .thermal .stamp.part span { border-color:#d97706; color:#d97706; }
  .thermal .stamp.no span { border-color:#b91c1c; color:#b91c1c; }
  .thermal .note { margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1; font-size:11px; color:#444; text-align:${start}; direction:${dir}; }
  .thermal .footer { margin-top:12px; padding-top:10px; border-top:1px dashed #cbd5e1; font-size:11px; color:#64748b; text-align:center; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
  .thermal .num { direction:ltr; unicode-bidi:isolate; display:inline-block; font-variant-numeric:tabular-nums; }
`;
}

function a4HeadHtml(s: Settings, lang: Lang, badge: string, badgeColor: string, meta: string, prefs?: DocFieldPrefs, headExtra = "") {
  const p = prefs || getDocFieldPrefs();
  const logo = p.showLogo ? `<img class="logo" src="${s.logo || DEFAULT_LOGO}" alt="logo"/>` : "";
  const companyName = p.showCompanyName ? `<h1>${esc((s.companyName || "").trim() || DEFAULT_NAME)}</h1>` : "";
  const phone = (p.showCompanyPhone && s.phone) ? `<div class="meta-line"><b>${tDoc(lang, "phone")}:</b><span class="num">${esc(s.phone)}</span></div>` : "";
  const address = (p.showCompanyAddress && s.address) ? `<div class="meta-line"><b>${tDoc(lang, "address")}:</b><span>${esc(s.address)}</span></div>` : "";
  const email = (p.showCompanyEmail && s.email) ? `<div class="meta-line"><span>${esc(s.email)}</span></div>` : "";
  const ice = (p.showCompanyTaxId && s.ice) ? `<div class="meta-line"><b>${tDoc(lang, "ice")}:</b><span class="num">${esc(s.ice)}</span></div>` : "";
  return `<div class="head">
    <div class="brand">${logo}${companyName}</div>
    <div class="details"><div class="meta"><div class="badge" style="background:${badgeColor}">${badge}</div>${meta}
      <div class="cmeta">
        ${phone}
        ${address}
        ${email}
        ${ice}
      </div>
    </div></div>
    ${headExtra}
  </div>`;
}

/** A5 CSS — compact version of A4 */
function a5Css(dir: "rtl" | "ltr") {
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  return `
  .invoice { background:#fff; color:#111; direction:${dir}; }
  .head { border-bottom:2px solid #10b981; padding-bottom:10px; }
  .head .brand { min-height:70px; display:flex; flex-direction:column; justify-content:center; align-items:center; margin-bottom:8px; text-align:center; }
  .head img.logo { width:100px; height:60px; object-fit:contain; background:#fff; }
  .head h1 { margin:4px 0 0; font-size:18px; font-weight:800; color:#111; }
  .head .details { display:flex; justify-content:flex-start; direction:${dir}; }
  .head .cmeta { font-size:10px; color:#64748b; line-height:1.6; white-space:pre-line; }
  .head .meta-line span { unicode-bidi:isolate; font-variant-numeric:tabular-nums; }
  .head .meta-line .num { direction:ltr; unicode-bidi:isolate; }
  .head .meta { direction:${dir}; text-align:${start}; font-size:10px; color:#444; line-height:1.6; min-width:180px; }
  .head .meta-line { display:flex; gap:4px; justify-content:flex-start; align-items:baseline; }
  .head .meta-line b { color:#64748b; font-weight:600; }
  .badge { display:inline-block; background:#10b981; color:#fff; font-weight:700; font-size:10px; padding:3px 8px; border-radius:999px; margin-bottom:4px; }
  .info { display:flex; justify-content:space-between; margin:12px 0; font-size:11px; gap:10px; flex-wrap:wrap; direction:${dir}; }
  .info .box { background:#f1f5f9; padding:8px 10px; border-radius:8px; min-width:140px; flex:1; color:#111; text-align:${start}; }
  .info .box b { display:block; color:#64748b; font-size:10px; font-weight:600; margin-bottom:2px; }
  table { width:100%; border-collapse:collapse; margin-top:6px; font-size:11px; color:#111; direction:${dir}; }
  thead th { background:#0f172a; color:#fff; padding:6px 5px; text-align:${start}; font-weight:700; }
  thead th.c-qty, tbody td.c-qty { text-align:center; }
  thead th.c-num, tbody td.c-num { text-align:${end}; }
  tbody td { padding:6px 5px; border-bottom:1px solid #e5e7eb; color:#111; text-align:${start}; }
  tbody td.c-num, tbody td.c-qty { font-variant-numeric:tabular-nums; white-space:nowrap; }
  tbody td.c-prod { font-weight:600; }
  tbody tr { break-inside:avoid; page-break-inside:avoid; }
  thead { display:table-header-group; }
  tbody tr:nth-child(even) td { background:#fafafa; }
  .totals { margin-top:12px; display:flex; justify-content:${dir === "rtl" ? "flex-start" : "flex-end"}; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
  .totals table { width:260px; }
  .totals td { padding:6px 8px; font-size:12px; text-align:${start}; }
  .totals td:last-child { text-align:${end}; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .totals .grand td { background:#10b981; color:#fff; font-weight:800; font-size:14px; }
  .totals .debt td { color:#b91c1c; font-weight:700; }
  .totals .paid td { color:#059669; font-weight:700; }
  .stamp { margin-top:10px; text-align:center; break-inside:avoid; page-break-inside:avoid; }
  .stamp span { display:inline-block; border:2px solid #111; border-radius:5px; padding:5px 18px; font-weight:800; font-size:12px; letter-spacing:0; text-transform:uppercase; }
  .stamp.ok span { border-color:#059669; color:#059669; }
  .stamp.part span { border-color:#d97706; color:#d97706; }
  .stamp.no span { border-color:#b91c1c; color:#b91c1c; }
  .footer { margin-top:18px; padding-top:10px; border-top:1px dashed #cbd5e1; font-size:10px; color:#64748b; text-align:center; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
`;
}

/** 55mm thermal CSS — the Facture design scaled to the narrow ticket width */
function thermal55Css(dir: "rtl" | "ltr") {
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  return `
  html,body { font-family:'Cairo','Tajawal',sans-serif; font-size:10px; color:#111 !important; background:#fff !important; }
  .thermal { background:#fff; color:#111; direction:${dir}; padding:2mm 1.5mm; }
  .thermal .head .brand { display:flex; flex-direction:column; justify-content:center; align-items:center; margin-bottom:2px; text-align:center; }
  .thermal .head img.logo { width:80px; height:50px; object-fit:contain; background:#fff; }
  .thermal .head h1 { margin:2px 0 0; font-size:14px; font-weight:800; color:#111; }
  .thermal .head .details { display:flex; justify-content:flex-start; direction:${dir}; }
  .thermal .head .cmeta { font-size:9px; color:#64748b; line-height:1.5; white-space:pre-line; }
  .thermal .head .meta-line span { unicode-bidi:isolate; font-variant-numeric:tabular-nums; }
  .thermal .head .meta-line .num { direction:ltr; unicode-bidi:isolate; }
  .thermal .head .meta { direction:${dir}; text-align:${start}; font-size:10px; color:#444; line-height:1.6; }
  .thermal .head .meta-line { display:flex; gap:4px; justify-content:flex-start; align-items:baseline; }
  .thermal .head .meta-line b { color:#64748b; font-weight:600; }
  .thermal .badge { display:inline-block; background:#10b981; color:#fff; font-weight:700; font-size:10px; padding:2px 10px; border-radius:999px; margin-bottom:4px; }
  .thermal .head { border-bottom:2px solid #10b981; padding-bottom:3px; }
  .thermal .info { display:flex; gap:8px; margin:3px 0 0; font-size:10px; color:#111; line-height:1.5; background:#f8fafc; border:1px solid #e2e8f0; border-radius:5px; padding:5px 7px; direction:${dir}; }
  .thermal .info .col { flex:1; min-width:0; }
  .thermal .info .row { display:flex; gap:5px; align-items:baseline; margin:1px 0; }
  .thermal .info b { color:#64748b; font-weight:600; white-space:nowrap; }
  .thermal .info .num { direction:ltr; unicode-bidi:isolate; font-variant-numeric:tabular-nums; }
  .thermal table { width:100%; border-collapse:collapse; margin-top:5px; font-size:9px; color:#111; direction:${dir}; }
  .thermal thead th { background:#0f172a; color:#fff; padding:5px 3px; text-align:${start}; font-weight:700; }
  .thermal thead th.c-qty, .thermal tbody td.c-qty { text-align:center; }
  .thermal thead th.c-num, .thermal tbody td.c-num { text-align:${end}; }
  .thermal tbody td { padding:5px 3px; border-bottom:1px solid #e5e7eb; color:#111; text-align:${start}; vertical-align:top; }
  .thermal tbody td.c-num, .thermal tbody td.c-qty { font-variant-numeric:tabular-nums; white-space:nowrap; }
  .thermal tbody td.c-prod { font-weight:600; }
  .thermal tbody tr { break-inside:avoid; page-break-inside:avoid; }
  .thermal thead { display:table-header-group; }
  .thermal tbody tr:nth-child(even) td { background:#fafafa; }
  .thermal .totals { margin-top:10px; display:flex; justify-content:${dir === "rtl" ? "flex-start" : "flex-end"}; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
  .thermal .totals table { width:170px; margin-top:0; }
  .thermal .totals td { padding:5px 6px; font-size:10px; text-align:${start}; border-bottom:none; }
  .thermal .totals td:last-child { text-align:${end}; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .thermal .totals .grand td { background:#10b981; color:#fff; font-weight:800; font-size:12px; }
  .thermal .totals .debt td { color:#b91c1c; font-weight:700; }
  .thermal .totals .paid td { color:#059669; font-weight:700; }
  .thermal .stamp { margin-top:8px; text-align:center; break-inside:avoid; page-break-inside:avoid; }
  .thermal .stamp span { display:inline-block; border:2px solid #111; border-radius:4px; padding:3px 12px; font-weight:800; font-size:11px; letter-spacing:0; text-transform:uppercase; }
  .thermal .stamp.ok span { border-color:#059669; color:#059669; }
  .thermal .stamp.part span { border-color:#d97706; color:#d97706; }
  .thermal .stamp.no span { border-color:#b91c1c; color:#b91c1c; }
  .thermal .note { margin-top:8px; padding-top:6px; border-top:1px dashed #cbd5e1; font-size:10px; color:#444; text-align:${start}; direction:${dir}; }
  .thermal .footer { margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1; font-size:9px; color:#64748b; text-align:center; direction:${dir}; break-inside:avoid; page-break-inside:avoid; }
  .thermal .num { direction:ltr; unicode-bidi:isolate; display:inline-block; font-variant-numeric:tabular-nums; }
`;
}

/** Helper to conditionally render a block based on field prefs */
function ifField(prefs: DocFieldPrefs, field: keyof DocFieldPrefs, content: string): string {
  return prefs[field] ? content : "";
}

/* Product unit lookup (saved sales/purchases only store the product name). Kept in memory, refreshed on change. */
let unitCache = new Map<string, string>();
function reloadUnits() {
  if (typeof indexedDB === "undefined") return;
  db.products
    .toArray()
    .then((list) => {
      unitCache = new Map(list.map((x) => [x.name.trim().toLowerCase(), (x.unit || "").trim()]));
    })
    .catch(() => {});
}
reloadUnits();
if (typeof indexedDB !== "undefined") {
  for (const h of ["creating", "updating", "deleting"] as const) (db.products.hook as any)(h, () => { setTimeout(reloadUnits, 300); });
}
const unitOf = (name: string) => unitCache.get(String(name || "").trim().toLowerCase()) || "";

/** Standard units are shown in the document language; custom units are left as typed. */
const UNIT_GROUPS: Record<Lang, string>[] = [
  { ar: "حبة", fr: "unité", en: "unit" },
  { ar: "كغ", fr: "kg", en: "kg" },
  { ar: "غ", fr: "g", en: "g" },
  { ar: "لتر", fr: "litre", en: "liter" },
  { ar: "علبة", fr: "boîte", en: "box" },
  { ar: "كرتونة", fr: "carton", en: "carton" },
  { ar: "قطعة", fr: "pièce", en: "piece" },
  { ar: "حزمة", fr: "paquet", en: "pack" },
  { ar: "قنينة", fr: "bouteille", en: "bottle" },
  { ar: "كيس", fr: "sac", en: "bag" },
  { ar: "دزينة", fr: "douzaine", en: "dozen" },
  { ar: "متر", fr: "mètre", en: "meter" },
];
const UNIT_ALIASES: Record<string, number> = {};
UNIT_GROUPS.forEach((g, i) => Object.values(g).forEach((v) => (UNIT_ALIASES[v.toLowerCase()] = i)));
["وحدة", "unite", "pcs", "pc", "كيلو", "كلغ", "غرام", "l", "boite", "كرتون", "piece", "m", "metre"].forEach((a, _i) => {
  const map: Record<string, number> = { "وحدة": 0, unite: 0, pcs: 0, pc: 0, "كيلو": 1, "كلغ": 1, "غرام": 2, l: 3, boite: 4, "كرتون": 5, piece: 6, m: 11, metre: 11 };
  UNIT_ALIASES[a] = map[a];
});
const unitLabel = (u: string, lang: Lang) => {
  const i = UNIT_ALIASES[(u || "").trim().toLowerCase()];
  return i === undefined ? u : UNIT_GROUPS[i][lang];
};

const UNIT_LABEL: Record<string, string> = { ar: "الوحدة", fr: "Unité", en: "Unit" };
const unitHead = (lang: Lang) => UNIT_LABEL[lang] || UNIT_LABEL.en;

type DocLine = { name: string; unit: string; qty: number; price: number; total: number };
const qtyText = (n: number) => String(Math.round((Number(n) || 0) * 1000) / 1000);


/* ───────────── Roll ticket (80 mm / 55 mm) — navy header table, total bar, QR, thank-you line ───────────── */

const TK_TXT: Record<string, { item: string; qty: string; unit: string; price: string; total: string; time: string; ticketNo: string; seller: string }> = {
  ar: { item: "الصنف", qty: "الكمية", unit: "الوحدة", price: "سعر الوحدة", total: "المجموع", time: "الساعة", ticketNo: "رقم الفاتورة", seller: "البائع" },
  fr: { item: "Article", qty: "Qté", unit: "Unité", price: "P.U.", total: "Total", time: "Heure", ticketNo: "N° facture", seller: "Vendeur" },
  en: { item: "Item", qty: "Qty", unit: "Unit", price: "Price", total: "Total", time: "Time", ticketNo: "Invoice no.", seller: "Seller" },
};
const IC = {
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 10h18M8 2.5v4M16 2.5v4"/><path d="M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2.5"/></svg>',
  cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="10.5" rx="1.5"/><circle cx="12" cy="12.25" r="2.6"/><path d="M5.5 10v4.5M18.5 10v4.5M4 19.5h16M6 21.5h12"/></svg>',
};

const latinDate = (ts: number) => {
  const d = new Date(ts);
  const z = (n: number) => String(n).padStart(2, "0");
  return { date: `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}`, time: `${z(d.getHours())}:${z(d.getMinutes())}` };
};

const DEFAULT_NAME = "Trackit";
/** Currency symbol for the document language (Arabic text never appears on FR/EN tickets). */
const curOf = (s: Settings, lang: Lang) => {
  const c = (s.currency || "").trim();
  if (lang === "ar") return c || "د.م.";
  return !c || /[\u0600-\u06FF]/.test(c) ? "DH" : c;
};
const DEFAULT_LOGO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse"><stop stop-color="#6366F1"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#g)"/><path d="M18 21h28M32 21v25" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/><circle cx="47" cy="45" r="4.2" fill="#FDE68A"/></svg>',
  );

const ST_TXT: Record<string, { paid: string; partial: string; debt: string; amountPaid: string; left: string }> = {
  ar: { paid: "مدفوع", partial: "دفع جزئي", debt: "دين", amountPaid: "المبلغ المدفوع", left: "المتبقي" },
  fr: { paid: "PAYÉ", partial: "PAIEMENT PARTIEL", debt: "DETTE", amountPaid: "Montant payé", left: "Reste à payer" },
  en: { paid: "PAID", partial: "PARTIAL", debt: "DEBT", amountPaid: "Amount paid", left: "Balance due" },
};

type TicketModel = {
  lang: Lang;
  s: Settings;
  p: DocFieldPrefs;
  title: string;
  ref: string;
  ts: number;
  partyLabel: string;
  party: string;
  lines: DocLine[];
  total: number;
  paid: number;
  pm?: PaymentMethod;
  note?: string;
  seller?: string;
  cashLabel?: string;
  /** Invoice discount: when > 0 the ticket shows subtotal and discount above the total. */
  discount?: number;
  subtotal?: number;
};

function ticketHtml(m: TicketModel) {
  const { lang, s, p } = m;
  const tx = TK_TXT[lang] || TK_TXT.en;
  const remaining = m.total - m.paid;
  const { date, time } = latinDate(m.ts);
  const logo = p.showLogo ? `<img class="tk-logo" src="${s.logo || DEFAULT_LOGO}" alt="logo"/>` : "";
  const shopName = (s.companyName || "").trim() || DEFAULT_NAME;
  const name = p.showCompanyName ? `<div class="tk-name">${esc(shopName)}</div>` : "";
  const sub: string[] = [];
  if (p.showCompanyPhone && s.phone) sub.push(`<span class="num">${esc(s.phone)}</span>`);
  if (p.showCompanyAddress && s.address) sub.push(esc(s.address));
  if (p.showCompanyTaxId && s.ice) sub.push(`${tDoc(lang, "ice")}: <span class="num">${esc(s.ice)}</span>`);
  const subHtml = sub.length ? `<div class="tk-sub">${sub.join(" · ")}</div>` : "";

  // right column (start side): invoice number + seller (+ customer when named); left column: date + time with icons
  const named = m.party && m.party !== m.cashLabel;
  const right =
    (p.showDocNumber ? `<div class="tk-r">${tx.ticketNo} : <b class="num">#${esc(m.ref)}</b></div>` : "") +
    (m.seller ? `<div class="tk-r">${tx.seller} : <b>${esc(m.seller)}</b></div>` : "") +
    (p.showCustomerSupplier && (named || !m.seller) ? `<div class="tk-r">${m.partyLabel} : <b>${esc(m.party)}</b></div>` : "");
  const left =
    (p.showDate ? `<div class="tk-l"><span>${tDoc(lang, "date")} : <b class="num">${date}</b></span></div>` : "") +
    `<div class="tk-l"><span>${tx.time} : <b class="num">${time}</b></span></div>`;

  const rows = m.lines
    .map(
      (l) =>
        `<tr><td class="it">${esc(l.name)}</td><td class="u">${esc(unitLabel(l.unit, lang) || "—")}</td><td class="q"><span class="num">${qtyText(l.qty)}</span></td><td class="n"><span class="num">${moneyPlain(l.price)}</span></td><td class="n"><span class="num">${moneyPlain(l.total)}</span></td></tr>`,
    )
    .join("");

  const discBar = (m.discount || 0) > 0.001
    ? `<div style="display:flex;justify-content:space-between;font-size:11px;padding:1px 2px"><span>${tDoc(lang, "subtotal")}</span><b class="num">${moneyPlain(m.subtotal ?? m.total + (m.discount || 0))}</b></div><div style="display:flex;justify-content:space-between;font-size:11px;padding:1px 2px"><span>${tDoc(lang, "discount")}</span><b class="num">-${moneyPlain(m.discount || 0)}</b></div>`
    : "";
  const totalBar = `${discBar}<div class="tk-total"><span>${tDoc(lang, "grandTotal")} :</span><b class="num">${moneyPlain(m.total)} ${esc(curOf(s, lang))}</b></div>`;
  const st = ST_TXT[lang] || ST_TXT.en;
  const cur = esc(curOf(s, lang));
  const kind = remaining <= 0.001 ? "paid" : m.paid > 0.001 ? "partial" : "debt";
  const extra = `<div class="tk-status tk-${kind}"><div class="tk-badge">${kind === "paid" ? "✓ " : ""}${st[kind]}</div>${
    kind === "paid"
      ? ""
      : `<div class="tk-line"><span>${st.amountPaid}</span><b class="num">${moneyPlain(m.paid)} ${cur}</b></div><div class="tk-line tk-debt"><span>${st.left}</span><b class="num">${moneyPlain(remaining)} ${cur}</b></div>`
  }</div>`;
  const pay = p.showPaymentMethod && m.pm ? `<div class="tk-pay"><span>${tDoc(lang, "paymentMethod")} : <b>${esc(pmLabel(lang, m.pm))}</b></span><i>${IC.cash}</i></div>` : "";
  const note = p.showNote && m.note ? `<div class="tk-note">${tDoc(lang, "note")}: ${esc(m.note)}</div>` : "";
  // the closing message comes only from Settings (no built-in "thanks" text)
  const thanks = p.showFooterNote ? `<div class="tk-thanks"><u></u><span>${esc((s.footerNote || "").trim() || shopName)}</span><u></u></div>` : "";

  return `<div class="thermal tk">
    <div class="tk-head">${logo}${name ? `<div class="tk-id">${name}</div>` : ""}</div>
    <div class="tk-rule"></div>
    <div class="tk-meta"><div class="tk-col tk-cr">${right}</div><div class="tk-col tk-cl">${left}</div></div>
    <div class="tk-dash"></div>
    <table class="tk-table"><thead><tr><th class="it">${tx.item}</th><th class="u">${tx.unit}</th><th class="q">${tx.qty}</th><th class="n">${tx.price}</th><th class="n">${tx.total}</th></tr></thead><tbody>${rows}</tbody></table>
    ${totalBar}
    ${extra}
    ${pay}
    ${note}
    ${thanks}
  </div>`;
}

function moneyPlain(n: number) {
  return (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
}

/** Roll-ticket stylesheet. k scales every size (1 = 80 mm, ~.8 = 55 mm). */
function ticketCss(dir: "rtl" | "ltr", k: number) {
  const px = (n: number) => `${(n * k).toFixed(2)}px`;
  const NAVY = "#18213e";
  const side = dir === "rtl" ? "right" : "left";
  return `
  html,body { font-family:'Cairo','Tajawal',sans-serif; color:#10162b !important; background:#fff !important; }
  .tk { direction:${dir}; font-size:${px(12)}; color:#10162b; line-height:1.3; padding:${px(2)} 0; }
  .tk .num { direction:ltr; unicode-bidi:isolate; display:inline-block; font-variant-numeric:tabular-nums; }
  .tk i { display:inline-flex; width:${px(17)}; height:${px(17)}; flex:none; color:${NAVY}; }
  .tk i svg { width:100%; height:100%; }
  .tk-head { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:${px(4)}; padding:${px(2)} 0 ${px(8)}; text-align:center; }
  .tk-logo { width:${px(84)}; max-height:${px(66)}; object-fit:contain; flex:none; }
  .tk-id { min-width:0; max-width:100%; text-align:center; }
  .tk-name { font-size:${px(27)}; font-weight:800; color:${NAVY}; line-height:1.12; word-break:break-word; }
  .tk-sub { font-size:${px(9.5)}; font-weight:600; color:#222; margin-top:${px(3)}; }
  .tk-rule { height:0; border-top:${px(1.4)} solid ${NAVY}; margin:0 0 ${px(8)}; }
  .tk-meta { display:flex; align-items:stretch; font-size:${px(12.5)}; }
  .tk-col { flex:1; min-width:0; display:flex; flex-direction:column; gap:${px(7)}; justify-content:center; }
  .tk-cr { padding-${side}:${px(2)}; }
  .tk-cl { border-${side === "right" ? "right" : "left"}:${px(1.4)} solid ${NAVY}; padding-${side}:${px(10)}; }
  .tk-r { font-weight:600; white-space:nowrap; }
  .tk-r b { font-weight:800; }
  .tk-l { display:flex; align-items:center; gap:${px(7)}; font-weight:600; }
  .tk-l b { font-weight:800; }
  .tk-dash { border-top:${px(1.2)} dashed #333; margin:${px(8)} 0 ${px(9)}; }
  .tk-table { width:100%; border-collapse:separate; border-spacing:0; }
  .tk-table thead th { background:${NAVY}; color:#fff !important; font-weight:700; padding:${px(7)} ${px(5)}; font-size:${px(12)}; -webkit-print-color-adjust:exact; print-color-adjust:exact; white-space:nowrap; }
  .tk-table thead th:first-child { border-start-start-radius:${px(11)}; border-end-start-radius:${px(11)}; padding-inline-start:${px(10)}; }
  .tk-table thead th:last-child { border-start-end-radius:${px(11)}; border-end-end-radius:${px(11)}; }
  .tk-table th.it, .tk-table td.it { text-align:start; width:38%; }
  .tk-table th.u, .tk-table td.u { text-align:center; }
  .tk-status { margin:${px(2)} 0 ${px(6)}; padding:${px(6)} ${px(8)} ${px(5)}; border:${px(1.6)} solid currentColor; border-radius:${px(11)}; }
  .tk-badge { text-align:center; font-weight:800; font-size:${px(16)}; letter-spacing:0; margin-bottom:${px(3)}; }
  .tk-paid { color:#0a7a3d; } .tk-partial { color:#b26a00; } .tk-debt { color:#b3261e; }
  .tk-status .tk-line { color:#10162b; }
  .tk-status.tk-debt .tk-badge, .tk-status.tk-partial .tk-badge { }
  .tk-table th.q, .tk-table td.q, .tk-table th.n, .tk-table td.n { text-align:center; }
  .tk-table tbody td { padding:${px(7)} ${px(3)}; vertical-align:middle; font-weight:700; font-size:${px(17)}; font-family:Arial,Helvetica,sans-serif; }
  .tk-table tbody td.it { font-family:'Cairo','Tajawal',sans-serif; font-size:${px(13)}; font-weight:700; line-height:1.25; word-break:break-word; padding-inline-start:${px(4)}; }
  .tk-table tbody tr { background-image:repeating-linear-gradient(90deg,#333 0 ${px(4)},transparent ${px(4)} ${px(7)}); background-repeat:no-repeat; background-position:left bottom; background-size:100% ${px(1.2)}; }
  .tk-table td.it small { font-size:${px(9.5)}; font-weight:500; color:#444; }
  .tk-total { display:flex; align-items:center; justify-content:space-between; gap:${px(6)}; background:${NAVY}; color:#fff; border-radius:${px(11)}; padding:${px(7)} ${px(12)}; margin:${px(12)} 0 ${px(8)}; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .tk-total span { font-size:${px(15)}; font-weight:800; }
  .tk-total b { font-size:${px(28)}; font-weight:800; font-family:Arial,Helvetica,sans-serif; line-height:1.1; }
  .tk-line { display:flex; justify-content:space-between; align-items:baseline; padding:${px(1)} ${px(8)}; font-size:${px(13)}; font-weight:700; }
  .tk-line b { font-family:Arial,Helvetica,sans-serif; font-size:${px(15)}; }
  .tk-debt { font-weight:800; }
  .tk-pay { display:flex; align-items:center; justify-content:center; gap:${px(10)}; margin:${px(8)} 0 ${px(4)}; font-size:${px(14.5)}; font-weight:700; }
  .tk-pay b { font-weight:800; }
  .tk-pay i { width:${px(30)}; height:${px(30)}; }
  .tk-note { font-size:${px(9.5)}; text-align:center; margin-top:${px(4)}; }
  .tk-thanks { display:flex; align-items:center; gap:${px(8)}; margin:${px(10)} 0 ${px(4)}; }
  .tk-thanks u { flex:1; border-top:${px(1.4)} solid ${NAVY}; text-decoration:none; }
${k < 1 ? `
  .tk-meta { font-size:${px(11.5)}; }
  .tk-cr { padding-${side}:${px(2)}; padding-${side === "right" ? "left" : "right"}:${px(6)}; }
  .tk-r { white-space:normal; }
  .tk-total span { font-size:${px(13)}; white-space:nowrap; }
  .tk-total b { font-size:${px(22)}; white-space:nowrap; }
` : ""}
  .tk-thanks span { font-size:${px(17)}; font-weight:800; color:${NAVY}; text-align:center; line-height:1.2; max-width:80%; }
`;
}


/** Builds the printable payload (page size, CSS, direction) for a document type. */
function docPayload(
  s: Settings,
  docType: DocType,
  title: string,
  filename: string,
  html: string,
): InvoicePreviewPayload {
  const lang = langOf(s);
  const dir = dirOf(lang);
  const base = { title, html, filename, dir, lang };
  if (docType === "ticket") return { ...base, widthMm: 80, extraCss: thermalCss(dir) + ticketCss(dir, 1) };
  if (docType === "a5") return { ...base, widthMm: 148, heightMm: 210, extraCss: a5Css(dir) };
  if (docType === "receipt55") return { ...base, widthMm: 55, extraCss: thermal55Css(dir) + ticketCss(dir, 0.8) };
  return { ...base, widthMm: 210, heightMm: 297, extraCss: a4Css(dir) };
}

function present(
  s: Settings,
  docType: DocType,
  title: string,
  filename: string,
  html: string,
) {
  showInvoicePreview(docPayload(s, docType, title, filename, html));
}

/* ===================== SALE ===================== */

function saleA4Html(sale: Sale, s: Settings, lang: Lang) {
  const p = getDocFieldPrefs();
  const remaining = sale.total - sale.paid;
  const ref = sale.invoiceNumber || `#${sale.id}`;
  const rows = sale.items
    .map(
      (i, idx) => `<tr>
      <td>${idx + 1}</td>${p.showProductColumn ? `<td class="c-prod">${esc(i.productName)}</td>` : ""}${p.showQtyColumn ? `<td class="c-qty">${esc(unitLabel(unitOf(i.productName), lang) || "—")}</td><td class="c-qty">${i.quantity}</td>` : ""}${p.showUnitPriceColumn ? `<td class="c-num">${fmoney(lang, i.unitSellPrice)}</td>` : ""}${p.showLineTotalColumn ? `<td class="c-num">${fmoney(lang, i.lineTotal)}</td>` : ""}
    </tr>`,
    )
    .join("");
  const headerCells = `<th>#</th>${p.showProductColumn ? `<th>${tDoc(lang, "product")}</th>` : ""}${p.showQtyColumn ? `<th class="c-qty">${unitHead(lang)}</th><th class="c-qty">${tDoc(lang, "qty")}</th>` : ""}${p.showUnitPriceColumn ? `<th class="c-num">${tDoc(lang, "unitPrice")}</th>` : ""}${p.showLineTotalColumn ? `<th class="c-num">${tDoc(lang, "lineTotal")}</th>` : ""}`;
  const meta = `${p.showDocNumber ? `<div class="meta-line"><b>${tDoc(lang, "number")}:</b><span class="num">${ref}</span></div>` : ""}
    ${p.showDate ? `<div class="meta-line"><b>${tDoc(lang, "date")}:</b><span class="num">${fdate(lang, sale.date)}</span></div>` : ""}`;
  const customerBox = p.showCustomerSupplier ? `<div class="box"><b>${tDoc(lang, "customer")}</b>${esc(sale.customerName || tDoc(lang, "cashCustomer"))}</div>` : "";
  const statusBox = p.showRemainingBalance ? `<div class="box"><b>${tDoc(lang, "status")}</b>${remaining > 0.001 ? `${tDoc(lang, "remaining")}: ${fmoney(lang, remaining)}` : tDoc(lang, "fullyPaid")}</div>` : "";
  const pmBox = (p.showPaymentMethod && sale.paymentMethod) ? `<div class="box"><b>${tDoc(lang, "paymentMethod")}</b>${esc(pmLabel(lang, sale.paymentMethod))}</div>` : "";
  // Totals: ONE total (no duplicated subtotal), then what was paid, then what remains.
  const discRows = (sale.discount || 0) > 0.001 ? `<tr><td>${tDoc(lang, "subtotal")}</td><td>${fmoney(lang, sale.subtotal ?? sale.total + (sale.discount || 0))}</td></tr><tr><td>${tDoc(lang, "discount")}</td><td>-${fmoney(lang, sale.discount || 0)}</td></tr>` : "";
  const grandRow = p.showGrandTotal ? `${discRows}<tr class="grand"><td>${tDoc(lang, "grandTotal")}</td><td>${fmoney(lang, sale.total)}</td></tr>` : "";
  const paidRow = p.showPaidAmount ? `<tr class="paid"><td>${tDoc(lang, "paid")}</td><td>${fmoney(lang, sale.paid)}</td></tr>` : "";
  const debtRow = (p.showRemainingBalance && remaining > 0.001) ? `<tr class="debt"><td>${tDoc(lang, "remaining")}</td><td>${fmoney(lang, remaining)}</td></tr>` : "";
  const stamp = p.showRemainingBalance
    ? remaining <= 0.001
      ? `<div class="stamp ok"><span>${tDoc(lang, "paidStamp")}</span></div>`
      : sale.paid > 0.001
        ? `<div class="stamp part"><span>${tDoc(lang, "partialStamp")}</span></div>`
        : `<div class="stamp no"><span>${tDoc(lang, "unpaidStamp")}</span></div>`
    : "";
  const noteRow = (p.showNote && sale.note) ? `<div class="footer" style="text-align:start">${tDoc(lang, "note")}: ${esc(sale.note)}</div>` : "";
  const footerRow = p.showFooterNote ? `<div class="footer">${esc((s.footerNote || "").trim() || (s.companyName || "").trim() || DEFAULT_NAME)}${s.phone ? ` · ${esc(s.phone)}` : ""}</div>` : "";
  return `<div class="invoice">
    ${a4HeadHtml(s, lang, tDoc(lang, "saleInvoice"), "#10b981", meta, p)}
    <div class="info">
      ${customerBox}
      ${statusBox}
      ${pmBox}
    </div>
    <table>
      <thead><tr>${headerCells}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="totals"><table>
      ${grandRow}
      ${paidRow}
      ${debtRow}
    </table></div>
    ${stamp}
    ${noteRow}
    ${footerRow}
  </div>`;
}

const saleLines = (sale: Sale): DocLine[] =>
  sale.items.map((i) => ({ name: i.productName, unit: unitOf(i.productName), qty: i.quantity, price: i.unitSellPrice, total: i.lineTotal }));

function saleTicketHtml(sale: Sale, s: Settings, lang: Lang) {
  return ticketHtml({
    lang, s, p: getDocFieldPrefs(), title: tDoc(lang, "saleTicket"), ref: sale.invoiceNumber || `#${sale.id}`, ts: sale.date,
    partyLabel: tDoc(lang, "customer"), party: sale.customerName || tDoc(lang, "cashCustomer"), cashLabel: tDoc(lang, "cashCustomer"), seller: sale.sellerName,
    lines: saleLines(sale), total: sale.total, paid: sale.paid, pm: sale.paymentMethod, discount: sale.discount, subtotal: sale.subtotal, note: sale.note,
  });
}

/** Printable payload of a saved sale — used by the preview and by PDF sharing. */
export function saleDocPayload(sale: Sale, s: Settings, docType: DocType): InvoicePreviewPayload {
  const lang = langOf(s);
  const ref = sale.invoiceNumber || `sale-${sale.id}`;
  return docPayload(
    s,
    docType,
    `${tDoc(lang, docType === "ticket" ? "saleTicket" : "saleInvoice")} ${ref}`,
    `${docType}-${ref}.pdf`,
    docType === "ticket" || docType === "receipt55" ? saleTicketHtml(sale, s, lang) : saleA4Html(sale, s, lang),
  );
}

export function printSaleDoc(sale: Sale, s: Settings, docType: DocType) {
  showInvoicePreview(saleDocPayload(sale, s, docType));
}

/** @deprecated use printSaleDoc */
export function printSaleInvoice(
  sale: Sale,
  s: Settings,
  options: { format?: InvoiceFormat; kind?: InvoiceKind } = {},
) {
  printSaleDoc(sale, s, docTypeOf(options.format || s.invoiceFormat || "a4"));
}

/* ===================== PURCHASE ===================== */

export type PurchaseInvoiceData = {
  id: string | number;
  invoiceNumber?: string;
  date: number;
  supplierName: string;
  total: number;
  paid: number;
  note?: string;
  /** Invoice discount (total is already net of it). */
  discount?: number;
  items: { productName: string; quantity: number; unitPrice: number; lineTotal: number }[];
  paymentMethod?: PaymentMethod;
};

function purchaseA4Html(data: PurchaseInvoiceData, s: Settings, lang: Lang) {
  const p = getDocFieldPrefs();
  const remaining = data.total - data.paid;
  const ref = data.invoiceNumber || `#${data.id}`;
  const rows = data.items
    .map(
      (i, idx) => `<tr>
      <td>${idx + 1}</td>${p.showProductColumn ? `<td class="c-prod">${esc(i.productName)}</td>` : ""}${p.showQtyColumn ? `<td class="c-qty">${esc(unitLabel(unitOf(i.productName), lang) || "—")}</td><td class="c-qty">${i.quantity}</td>` : ""}${p.showUnitPriceColumn ? `<td class="c-num">${fmoney(lang, i.unitPrice)}</td>` : ""}${p.showLineTotalColumn ? `<td class="c-num">${fmoney(lang, i.lineTotal)}</td>` : ""}
    </tr>`,
    )
    .join("");
  const headerCells = `<th>#</th>${p.showProductColumn ? `<th>${tDoc(lang, "product")}</th>` : ""}${p.showQtyColumn ? `<th class="c-qty">${unitHead(lang)}</th><th class="c-qty">${tDoc(lang, "qty")}</th>` : ""}${p.showUnitPriceColumn ? `<th class="c-num">${tDoc(lang, "unitPrice")}</th>` : ""}${p.showLineTotalColumn ? `<th class="c-num">${tDoc(lang, "lineTotal")}</th>` : ""}`;
  const meta = `${p.showDocNumber ? `<div class="meta-line"><b>${tDoc(lang, "number")}:</b><span class="num">${ref}</span></div>` : ""}
    ${p.showDate ? `<div class="meta-line"><b>${tDoc(lang, "date")}:</b><span class="num">${fdate(lang, data.date)}</span></div>` : ""}`;
  const supplierBox = p.showCustomerSupplier ? `<div class="box"><b>${tDoc(lang, "supplier")}</b>${esc(data.supplierName)}</div>` : "";
  const statusBox = p.showRemainingBalance ? `<div class="box"><b>${tDoc(lang, "status")}</b>${remaining > 0.001 ? `${tDoc(lang, "remaining")}: ${fmoney(lang, remaining)}` : tDoc(lang, "fullyPaid")}</div>` : "";
  const pmBox = (p.showPaymentMethod && data.paymentMethod) ? `<div class="box"><b>${tDoc(lang, "paymentMethod")}</b>${esc(pmLabel(lang, data.paymentMethod))}</div>` : "";
  // Totals: ONE total (no duplicated subtotal), then what was paid, then what remains.
  const discRows = (data.discount || 0) > 0.001 ? `<tr><td>${tDoc(lang, "subtotal")}</td><td>${fmoney(lang, data.total + (data.discount || 0))}</td></tr><tr><td>${tDoc(lang, "discount")}</td><td>-${fmoney(lang, data.discount || 0)}</td></tr>` : "";
  const grandRow = p.showGrandTotal ? `${discRows}<tr class="grand"><td>${tDoc(lang, "grandTotal")}</td><td>${fmoney(lang, data.total)}</td></tr>` : "";
  const paidRow = p.showPaidAmount ? `<tr class="paid"><td>${tDoc(lang, "paid")}</td><td>${fmoney(lang, data.paid)}</td></tr>` : "";
  const debtRow = (p.showRemainingBalance && remaining > 0.001) ? `<tr class="debt"><td>${tDoc(lang, "remaining")}</td><td>${fmoney(lang, remaining)}</td></tr>` : "";
  const stamp = p.showRemainingBalance
    ? remaining <= 0.001
      ? `<div class="stamp ok"><span>${tDoc(lang, "paidStamp")}</span></div>`
      : data.paid > 0.001
        ? `<div class="stamp part"><span>${tDoc(lang, "partialStamp")}</span></div>`
        : `<div class="stamp no"><span>${tDoc(lang, "unpaidStamp")}</span></div>`
    : "";
  const noteRow = (p.showNote && data.note) ? `<div class="footer" style="text-align:start">${tDoc(lang, "note")}: ${esc(data.note)}</div>` : "";
  const footerRow = p.showFooterNote ? `<div class="footer">${esc(s.footerNote || "")}</div>` : "";
  return `<div class="invoice">
    ${a4HeadHtml(s, lang, tDoc(lang, "purchaseInvoice"), "#3b82f6", meta, p)}
    <div class="info">
      ${supplierBox}
      ${statusBox}
      ${pmBox}
    </div>
    <table>
      <thead><tr>${headerCells}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="totals"><table>
      ${grandRow}
      ${paidRow}
      ${debtRow}
    </table></div>
    ${stamp}
    ${noteRow}
    ${footerRow}
  </div>`;
}

const purchaseLines = (d: PurchaseInvoiceData): DocLine[] =>
  d.items.map((i) => ({ name: i.productName, unit: unitOf(i.productName), qty: i.quantity, price: i.unitPrice, total: i.lineTotal }));

function purchaseTicketHtml(data: PurchaseInvoiceData, s: Settings, lang: Lang) {
  return ticketHtml({
    lang, s, p: getDocFieldPrefs(), title: tDoc(lang, "purchaseTicket"), ref: data.invoiceNumber || `#${data.id}`, ts: data.date,
    partyLabel: tDoc(lang, "supplier"), party: data.supplierName,
    lines: purchaseLines(data), total: data.total, paid: data.paid, pm: data.paymentMethod, note: data.note, discount: data.discount,
  });
}

/** Printable payload of a saved purchase — used by the preview and by PDF sharing. */
export function purchaseDocPayload(data: PurchaseInvoiceData, s: Settings, docType: DocType): InvoicePreviewPayload {
  const lang = langOf(s);
  const ref = data.invoiceNumber || `purchase-${data.id}`;
  return docPayload(
    s,
    docType,
    `${tDoc(lang, docType === "ticket" ? "purchaseTicket" : "purchaseInvoice")} ${ref}`,
    `${docType}-${ref}.pdf`,
    docType === "ticket" || docType === "receipt55" ? purchaseTicketHtml(data, s, lang) : purchaseA4Html(data, s, lang),
  );
}

export function printPurchaseDoc(data: PurchaseInvoiceData, s: Settings, docType: DocType) {
  showInvoicePreview(purchaseDocPayload(data, s, docType));
}

/** @deprecated use printPurchaseDoc */
export function printPurchaseInvoice(
  data: PurchaseInvoiceData,
  s: Settings,
  options: { format?: InvoiceFormat; kind?: InvoiceKind } = {},
) {
  printPurchaseDoc(data, s, docTypeOf(options.format || s.invoiceFormat || "a4"));
}

/* ===================== DEBT PAYMENT ===================== */

export type DebtDocData = {
  /** Receipt number, e.g. R-000001 */
  invoiceNumber?: string;
  id?: number;
  date: number;
  /** customer = collection (money in), supplier = settlement (money out) */
  type: "customer" | "supplier";
  partyName: string;
  amount: number;
  refInvoiceNumber?: string;
  refType: "sale" | "purchase";
  refTotal?: number;
  balanceBefore?: number;
  balanceAfter?: number;
  note?: string;
  /** How the debt was settled: cash, cheque, or bank transfer. */
  paymentMethod?: PaymentMethod;
};


function debtA4Html(d: DebtDocData, s: Settings, lang: Lang) {
  const p = getDocFieldPrefs();
  const ref = d.invoiceNumber || `#${d.id ?? ""}`;
  const meta = `${p.showDocNumber ? `<div class="meta-line"><b>${tDoc(lang, "number")}:</b><span class="num">${ref}</span></div>` : ""}
    ${p.showDate ? `<div class="meta-line"><b>${tDoc(lang, "date")}:</b><span class="num">${fdate(lang, d.date)}</span></div>` : ""}`;
  const settled = (d.balanceAfter ?? 1) <= 0.001;
  const partyBox = p.showCustomerSupplier ? `<div class="box"><b>${tDoc(lang, d.type === "customer" ? "customer" : "supplier")}</b>${esc(d.partyName)}</div>` : "";
  const refBox = p.showCustomerSupplier ? `<div class="box"><b>${tDoc(lang, "refDoc")}</b>${esc(d.refInvoiceNumber || "-")}</div>` : "";
  const pmBox = (p.showPaymentMethod && d.paymentMethod) ? `<div class="box"><b>${tDoc(lang, "paymentMethod")}</b>${esc(pmLabel(lang, d.paymentMethod))}</div>` : "";
  const debtValueRow = p.showSubtotal ? `<tr><td>${tDoc(lang, "debtValue")}</td><td>${fmoney(lang, d.balanceBefore ?? d.refTotal ?? 0)}</td></tr>` : "";
  const amountRow = p.showGrandTotal ? `<tr class="grand"><td>${tDoc(lang, "amountNow")}</td><td>${fmoney(lang, d.amount)}</td></tr>` : "";
  const remainingRow = p.showRemainingBalance ? (settled
    ? `<tr class="paid"><td>${tDoc(lang, "remaining")}</td><td>${fmoney(lang, 0)}</td></tr>`
    : `<tr class="debt"><td>${tDoc(lang, "debt")}</td><td>${fmoney(lang, d.balanceAfter ?? 0)}</td></tr>`) : "";
  const noteRow = (p.showNote && d.note) ? `<div class="footer" style="text-align:start">${tDoc(lang, "note")}: ${esc(d.note)}</div>` : "";
  const footerRow = p.showFooterNote ? `<div class="footer">${esc((s.footerNote || "").trim() || (s.companyName || "").trim() || DEFAULT_NAME)}${s.phone ? ` · ${esc(s.phone)}` : ""}</div>` : "";
  return `<div class="invoice">
    ${a4HeadHtml(s, lang, tDoc(lang, "debtInvoice"), d.type === "customer" ? "#10b981" : "#f59e0b", meta, p)}
    <div class="info">
      ${partyBox}
      ${refBox}
      ${pmBox}
    </div>
    <div class="totals"><table>
      ${debtValueRow}
      ${amountRow}
      ${remainingRow}
    </table></div>
    ${noteRow}
    ${footerRow}
  </div>`;
}

function debtTicketHtml(d: DebtDocData, s: Settings, lang: Lang) {
  const p = getDocFieldPrefs();
  const ref = d.invoiceNumber || `#${d.id ?? ""}`;
  const settled = (d.balanceAfter ?? 1) <= 0.001;
  const numRow = p.showDocNumber ? `<div class="row"><b>${tDoc(lang, "number")}:</b><span class="num">${ref}</span></div>` : "";
  const dateRow = p.showDate ? `<div class="row"><b>${tDoc(lang, "date")}:</b><span class="num">${fdate(lang, d.date)}</span></div>` : "";
  const partyRow = p.showCustomerSupplier ? `<div class="row"><b>${tDoc(lang, d.type === "customer" ? "customer" : "supplier")}:</b><span>${esc(d.partyName)}</span></div>` : "";
  const refRow = p.showCustomerSupplier ? `<div class="row"><b>${tDoc(lang, "refDoc")}:</b><span>${esc(d.refInvoiceNumber || "-")}</span></div>` : "";
  const pmRow = (p.showPaymentMethod && d.paymentMethod) ? `<div class="row"><b>${tDoc(lang, "paymentMethod")}:</b><span>${esc(pmLabel(lang, d.paymentMethod))}</span></div>` : "";
  const debtValueRow = p.showSubtotal ? `<tr><td>${tDoc(lang, "debtValue")}</td><td>${fmoney(lang, d.balanceBefore ?? d.refTotal ?? 0)}</td></tr>` : "";
  const amountRow = p.showGrandTotal ? `<tr class="grand"><td>${tDoc(lang, "amountNow")}</td><td>${fmoney(lang, d.amount)}</td></tr>` : "";
  const remainingRow = p.showRemainingBalance ? (settled
    ? `<tr class="paid"><td>${tDoc(lang, "remaining")}</td><td>${fmoney(lang, 0)}</td></tr>`
    : `<tr class="debt"><td>${tDoc(lang, "remaining")}</td><td>${fmoney(lang, d.balanceAfter ?? 0)}</td></tr>`) : "";
  const stamp = p.showRemainingBalance
    ? settled
      ? `<div class="stamp ok"><span>${tDoc(lang, "paidStamp")}</span></div>`
      : `<div class="stamp part"><span>${tDoc(lang, "partialStamp")}</span></div>`
    : "";
  const noteRow = (p.showNote && d.note) ? `<div class="note">${tDoc(lang, "note")}: ${esc(d.note)}</div>` : "";
  const footerRow = p.showFooterNote ? `<div class="footer">${esc((s.footerNote || "").trim() || (s.companyName || "").trim() || DEFAULT_NAME)}${s.phone ? ` · ${esc(s.phone)}` : ""}</div>` : "";
  const infoHtml = `<div class="info">
      <div class="col">${numRow}${dateRow}</div>
      <div class="col">${partyRow}${refRow}${pmRow}</div>
    </div>`;
  return `<div class="thermal">
    ${a4HeadHtml(s, lang, tDoc(lang, "debtTicket"), d.type === "customer" ? "#10b981" : "#f59e0b", "", p, infoHtml)}
    <div class="totals"><table>
      ${debtValueRow}
      ${amountRow}
      ${remainingRow}
    </table></div>
    ${stamp}
    ${noteRow}
    ${footerRow}
  </div>`;
}

/* ===================== WHATSAPP SHARING ===================== */

/** Builds a plain-text summary of a sale for WhatsApp sharing. */
export function saleWhatsAppText(sale: Sale, s: Settings, lang: Lang): string {
  const ref = sale.invoiceNumber || `#${sale.id}`;
  const lines: string[] = [];
  lines.push(`*${esc(s.companyName || "")}*`);
  lines.push(`*${tDoc(lang, "saleInvoice")} ${ref}*`);
  lines.push(`${tDoc(lang, "date")}: ${fdate(lang, sale.date)}`);
  if (sale.customerName) lines.push(`${tDoc(lang, "customer")}: ${sale.customerName}`);
  lines.push("");
  for (const item of sale.items) {
    lines.push(`• ${item.productName} × ${item.quantity} = ${fmoney(lang, item.lineTotal)}`);
  }
  lines.push("");
  if ((sale.discount || 0) > 0.001) lines.push(`${tDoc(lang, "discount")}: -${fmoney(lang, sale.discount || 0)}`);
  lines.push(`${tDoc(lang, "grandTotal")}: ${fmoney(lang, sale.total)}`);
  lines.push(`${tDoc(lang, "paid")}: ${fmoney(lang, sale.paid)}`);
  const remaining = sale.total - sale.paid;
  if (remaining > 0.001) lines.push(`${tDoc(lang, "remaining")}: ${fmoney(lang, remaining)}`);
  if (sale.paymentMethod) lines.push(`${tDoc(lang, "paymentMethod")}: ${pmLabel(lang, sale.paymentMethod)}`);
  if (sale.note) lines.push(`${tDoc(lang, "note")}: ${sale.note}`);
  if (s.footerNote) lines.push(s.footerNote);
  return lines.join("\n");
}

/** Builds a plain-text summary of a purchase for WhatsApp sharing. */
export function purchaseWhatsAppText(data: PurchaseInvoiceData, s: Settings, lang: Lang): string {
  const ref = data.invoiceNumber || `#${data.id}`;
  const lines: string[] = [];
  lines.push(`*${esc(s.companyName || "")}*`);
  lines.push(`*${tDoc(lang, "purchaseInvoice")} ${ref}*`);
  lines.push(`${tDoc(lang, "date")}: ${fdate(lang, data.date)}`);
  lines.push(`${tDoc(lang, "supplier")}: ${data.supplierName}`);
  lines.push("");
  for (const item of data.items) {
    lines.push(`• ${item.productName} × ${item.quantity} = ${fmoney(lang, item.lineTotal)}`);
  }
  lines.push("");
  if ((data.discount || 0) > 0.001) lines.push(`${tDoc(lang, "discount")}: -${fmoney(lang, data.discount || 0)}`);
  lines.push(`${tDoc(lang, "grandTotal")}: ${fmoney(lang, data.total)}`);
  lines.push(`${tDoc(lang, "paid")}: ${fmoney(lang, data.paid)}`);
  const remaining = data.total - data.paid;
  if (remaining > 0.001) lines.push(`${tDoc(lang, "remaining")}: ${fmoney(lang, remaining)}`);
  if (data.paymentMethod) lines.push(`${tDoc(lang, "paymentMethod")}: ${pmLabel(lang, data.paymentMethod)}`);
  if (data.note) lines.push(`${tDoc(lang, "note")}: ${data.note}`);
  if (s.footerNote) lines.push(s.footerNote);
  return lines.join("\n");
}

/** Builds a plain-text summary of a debt payment for WhatsApp sharing. */
export function debtWhatsAppText(d: DebtDocData, s: Settings, lang: Lang): string {
  const ref = d.invoiceNumber || `#${d.id ?? ""}`;
  const lines: string[] = [];
  lines.push(`*${esc(s.companyName || "")}*`);
  lines.push(`*${tDoc(lang, "debtTicket")} ${ref}*`);
  lines.push(`${tDoc(lang, "date")}: ${fdate(lang, d.date)}`);
  lines.push(`${tDoc(lang, d.type === "customer" ? "customer" : "supplier")}: ${d.partyName}`);
  lines.push(`${tDoc(lang, "refDoc")}: ${d.refInvoiceNumber || "-"}`);
  lines.push("");
  lines.push(`${tDoc(lang, "amountNow")}: ${fmoney(lang, d.amount)}`);
  if (d.balanceAfter !== undefined) {
    lines.push(`${tDoc(lang, "remaining")}: ${fmoney(lang, d.balanceAfter)}`);
  }
  if (d.paymentMethod) lines.push(`${tDoc(lang, "paymentMethod")}: ${pmLabel(lang, d.paymentMethod)}`);
  if (d.note) lines.push(`${tDoc(lang, "note")}: ${d.note}`);
  if (s.footerNote) lines.push(s.footerNote);
  return lines.join("\n");
}

/** Printable payload of a saved payment receipt — used by the preview and by PDF sharing. */
export function debtDocPayload(d: DebtDocData, s: Settings, docType: DocType): InvoicePreviewPayload {
  const lang = langOf(s);
  const ref = d.invoiceNumber || `payment-${d.id ?? d.date}`;
  return docPayload(
    s,
    docType,
    `${tDoc(lang, docType === "ticket" ? "debtTicket" : "debtInvoice")} ${ref}`,
    `${docType}-${ref}.pdf`,
    docType === "ticket" || docType === "receipt55" ? debtTicketHtml(d, s, lang) : debtA4Html(d, s, lang),
  );
}

export function printDebtDoc(d: DebtDocData, s: Settings, docType: DocType) {
  showInvoicePreview(debtDocPayload(d, s, docType));
}

/** Building blocks for documents defined outside this file (stock documents). */
export { a4HeadHtml as docHeadHtml, docPayload as buildDocPayload, langOf as docLangOf, fdate as docFdate, fmoney as docFmoney, esc as docEsc, DEFAULT_LOGO as DOC_DEFAULT_LOGO, DEFAULT_NAME as DOC_DEFAULT_NAME };
