import { PAGE, CONTENT_H, type CataloguePage, type PageBlock } from "./model";

/**
 * Catalogue → HTML. One fixed-size A4 `<section class="kt-page">` per page, with
 * absolute-millimetre geometry, so the on-screen preview, the printer and the
 * PDF all show exactly the same page.
 */

export type CatLang = "ar" | "fr" | "en";

export type CatalogueMeta = {
  lang: CatLang;
  companyName: string;
  logo?: string;
  phone?: string;
  address?: string;
  email?: string;
  /** Currency label to print after each price. */
  currency: string;
  /** Pre-formatted date line for the cover. */
  dateLabel: string;
  totalProducts: number;
  totalCategories: number;
};

const TXT: Record<CatLang, Record<string, string>> = {
  ar: { catalogue: "كتالوج المنتجات", products: "منتج", categories: "صنف", uncategorized: "منتجات أخرى", cont: "تابع", page: "صفحة", of: "من", noPrice: "—" },
  fr: { catalogue: "Catalogue produits", products: "produits", categories: "catégories", uncategorized: "Autres produits", cont: "suite", page: "Page", of: "sur", noPrice: "—" },
  en: { catalogue: "Product catalogue", products: "products", categories: "categories", uncategorized: "Other products", cont: "continued", page: "Page", of: "of", noPrice: "—" },
};
const LOCALE: Record<CatLang, string> = { ar: "ar-MA-u-nu-latn", fr: "fr-FR", en: "en-US" };

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function fmtPrice(n: number, lang: CatLang) {
  return n.toLocaleString(LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export const catLabel = (cat: string, lang: CatLang) => cat || TXT[lang].uncategorized;

/** Page CSS. Shared by preview, print and PDF. Colours: ink + one bronze accent. */
export const CATALOGUE_CSS = `
.kt-doc{--ink:#171b26;--muted:#7b7f8a;--line:#e6e1d8;--accent:#9a7b4f;--soft:#f6f3ee;font-family:'Cairo','Tajawal','Segoe UI',sans-serif;color:var(--ink)}
.kt-doc *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.kt-page{position:relative;width:${PAGE.w}mm;height:${PAGE.h}mm;background:#fff;overflow:hidden;page-break-after:always;break-after:page}
.kt-page:last-child{page-break-after:auto;break-after:auto}
.kt-run{position:absolute;top:10mm;left:${PAGE.marginX}mm;right:${PAGE.marginX}mm;height:8mm;display:flex;justify-content:space-between;align-items:center;font-size:2.9mm;letter-spacing:.18em;text-transform:uppercase;color:var(--muted);border-bottom:.25mm solid var(--line)}
.kt-run b{font-weight:700;color:var(--ink)}
.kt-body{position:absolute;top:${PAGE.top}mm;left:${PAGE.marginX}mm;right:${PAGE.marginX}mm;height:${CONTENT_H}mm}
.kt-foot{position:absolute;bottom:9mm;left:${PAGE.marginX}mm;right:${PAGE.marginX}mm;height:7mm;display:flex;justify-content:space-between;align-items:center;font-size:3mm;color:var(--muted);border-top:.25mm solid var(--line);padding-top:2mm}
.kt-foot .n{font-weight:700;color:var(--ink);letter-spacing:.05em}
.kt-head{height:${PAGE.headingH}mm;display:flex;align-items:center;gap:4mm}
.kt-head .no{font-size:9mm;font-weight:300;line-height:1;color:var(--accent);min-width:13mm}
.kt-head .tt{flex:1;min-width:0}
.kt-head h2{margin:0;font-size:6.4mm;font-weight:800;line-height:1.25;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kt-head .ct{font-size:3mm;color:var(--muted);margin-top:.5mm}
.kt-head .rule{flex:0 0 22mm;height:.4mm;background:var(--accent)}
.kt-cont{height:${PAGE.contH}mm;display:flex;align-items:center;gap:3mm;font-size:3.4mm;font-weight:600;color:var(--muted)}
.kt-cont:before{content:"";width:8mm;height:.4mm;background:var(--accent)}
.kt-cont i{font-style:normal;font-weight:400;opacity:.8}
.kt-row{height:${PAGE.rowH}mm;margin-bottom:${PAGE.rowGap}mm;display:grid;grid-template-columns:repeat(${PAGE.cols},1fr);gap:${PAGE.gap}mm}
.kt-card{display:flex;flex-direction:column;min-width:0;height:${PAGE.rowH}mm}
.kt-img{height:50mm;border:.25mm solid var(--line);border-radius:2.2mm;background:#fff;overflow:hidden;display:flex;align-items:center;justify-content:center}
.kt-img img{width:100%;height:100%;object-fit:contain;display:block}
.kt-img.ph{background:var(--soft)}
.kt-img.ph svg{width:16mm;height:16mm}
.kt-name{margin-top:2mm;height:9.4mm;font-size:3.5mm;font-weight:600;line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.kt-price{margin-top:auto;display:flex;align-items:baseline;gap:1.5mm;flex-wrap:nowrap;white-space:nowrap;overflow:hidden;border-top:.35mm solid var(--accent);padding-top:1.3mm;height:8.4mm}
.kt-price b{font-size:4.8mm;font-weight:800;color:var(--ink)}
.kt-price span{font-size:3mm;color:var(--accent);font-weight:700}
.kt-price em{font-style:normal;font-size:2.8mm;color:var(--muted);overflow:hidden;text-overflow:ellipsis}
.kt-cover{display:flex;flex-direction:column;align-items:center;text-align:center}
.kt-cover .bar{position:absolute;top:0;bottom:0;inset-inline-start:0;width:9mm;background:var(--ink)}
.kt-cover .bar:after{content:"";position:absolute;top:0;bottom:0;inset-inline-end:-1.2mm;width:1.2mm;background:var(--accent)}
.kt-cover .mid{position:absolute;top:70mm;left:34mm;right:25mm;display:flex;flex-direction:column;align-items:center}
.kt-cover .logo{height:48mm;max-width:90mm;display:flex;align-items:center;justify-content:center}
.kt-cover .logo img{max-height:48mm;max-width:90mm;object-fit:contain}
.kt-cover .wm{font-size:15mm;font-weight:800;line-height:1.15;letter-spacing:.02em;word-break:break-word;max-height:48mm;overflow:hidden}
.kt-cover .sep{width:24mm;height:.6mm;background:var(--accent);margin:12mm 0 9mm}
.kt-cover .ttl{font-size:8mm;font-weight:300;letter-spacing:.32em;text-transform:uppercase}
.kt-cover .ttl.ar{letter-spacing:.04em;font-weight:600}
.kt-cover .sub{margin-top:5mm;font-size:3.8mm;color:var(--muted)}
.kt-cover .ctc{position:absolute;bottom:20mm;left:34mm;right:25mm;text-align:center;font-size:3.4mm;color:var(--muted);line-height:1.7;border-top:.25mm solid var(--line);padding-top:5mm}
.kt-cover .ctc b{color:var(--ink);font-weight:700}
`;

const PLACEHOLDER = `<svg viewBox="0 0 48 48" fill="none" stroke="#b9b2a4" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M24 5 41 14v20L24 43 7 34V14z"/><path d="M7 14l17 9 17-9M24 23v20"/></svg>`;

function card(it: { name: string; image?: string; unit?: string; price: number }, m: CatalogueMeta) {
  const img = it.image
    ? `<div class="kt-img"><img src="${esc(it.image)}" alt=""></div>`
    : `<div class="kt-img ph">${PLACEHOLDER}</div>`;
  const price = it.price
    ? `<b>${fmtPrice(it.price, m.lang)}</b><span>${esc(m.currency)}</span>${it.unit ? `<em>/ ${esc(it.unit)}</em>` : ""}`
    : `<b>${TXT[m.lang].noPrice}</b>`;
  return `<div class="kt-card">${img}<div class="kt-name">${esc(it.name)}</div><div class="kt-price">${price}</div></div>`;
}

function block(b: PageBlock, m: CatalogueMeta) {
  const t = TXT[m.lang];
  if (b.kind === "heading") {
    const no = String(b.index).padStart(2, "0");
    return `<div class="kt-head"><div class="no">${no}</div><div class="tt"><h2>${esc(catLabel(b.category, m.lang))}</h2><div class="ct">${b.count} ${t.products}</div></div><div class="rule"></div></div>`;
  }
  if (b.kind === "continued") return `<div class="kt-cont">${esc(catLabel(b.category, m.lang))} <i>— ${t.cont}</i></div>`;
  return `<div class="kt-row">${b.items.map((i) => card(i, m)).join("")}</div>`;
}

function cover(m: CatalogueMeta) {
  const t = TXT[m.lang];
  const mark = m.logo
    ? `<div class="logo"><img src="${esc(m.logo)}" alt=""></div>`
    : `<div class="wm">${esc(m.companyName)}</div>`;
  const ctc = [m.address, m.phone, m.email].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");
  return `<section class="kt-page kt-cover"><div class="bar"></div>
  <div class="mid">${mark}${m.logo ? `<div style="margin-top:8mm;font-size:6mm;font-weight:800">${esc(m.companyName)}</div>` : ""}
  <div class="sep"></div><div class="ttl ${m.lang === "ar" ? "ar" : ""}">${t.catalogue}</div>
  <div class="sub">${esc(m.dateLabel)} &nbsp;·&nbsp; ${m.totalProducts} ${t.products} &nbsp;·&nbsp; ${m.totalCategories} ${t.categories}</div></div>
  ${ctc ? `<div class="ctc">${ctc}</div>` : ""}</section>`;
}

/** The full document body (cover + product pages), one `.kt-page` each. */
export function renderPages(pages: CataloguePage[], m: CatalogueMeta): string[] {
  const t = TXT[m.lang];
  const total = pages.length + 1;
  const out = [cover(m)];
  pages.forEach((p, i) => {
    out.push(`<section class="kt-page"><div class="kt-run"><b>${esc(m.companyName)}</b><span>${t.catalogue}</span></div>
    <div class="kt-body">${p.blocks.map((b) => block(b, m)).join("")}</div>
    <div class="kt-foot"><span>${esc(m.companyName)}</span><span class="n"><bdi dir="ltr">${i + 2} / ${total}</bdi></span></div></section>`);
  });
  return out;
}

export const wrapDoc = (inner: string, lang: CatLang) =>
  `<div class="kt-doc" dir="${lang === "ar" ? "rtl" : "ltr"}" lang="${lang}">${inner}</div>`;
