import { type CataloguePage, type PageBlock, type Geo, type ResolvedStyle } from "./model";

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
  style: ResolvedStyle;
  /** Preview only: adds drag handles / hide buttons / data attributes. Never set for PDF and print. */
  interactive?: boolean;
};

const TXT: Record<CatLang, Record<string, string>> = {
  ar: { catalogue: "كتالوج المنتجات", products: "منتج", categories: "صنف", uncategorized: "منتجات أخرى", cont: "تابع", page: "صفحة", of: "من", noPrice: "—" },
  fr: { catalogue: "Catalogue produits", products: "produits", categories: "catégories", uncategorized: "Autres produits", cont: "suite", page: "Page", of: "sur", noPrice: "—" },
  en: { catalogue: "Product catalogue", products: "products", categories: "categories", uncategorized: "Other products", cont: "continued", page: "Page", of: "of", noPrice: "—" },
};
const HIDE: Record<CatLang, string> = { ar: "إخفاء", fr: "Masquer", en: "Hide" };
const LOCALE: Record<CatLang, string> = { ar: "ar-MA-u-nu-latn", fr: "fr-FR", en: "en-US" };

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function fmtPrice(n: number, lang: CatLang) {
  return n.toLocaleString(LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export const catLabel = (cat: string, lang: CatLang) => cat || TXT[lang].uncategorized;

/** Page CSS, generated from the page geometry. Shared by preview, print and PDF (so they are identical). */
export function catalogueCss(g: Geo, theme: "orange" | "classic" = "orange") {
  const t = theme === "orange"
    ? { ink: "#1f2430", muted: "#7a7f8c", line: "#f1dccb", accent: "#f26a1b", soft: "#fff4ec", deep: "#d9560a" }
    : { ink: "#171b26", muted: "#7b7f8a", line: "#e6e1d8", accent: "#9a7b4f", soft: "#f6f3ee", deep: "#7d633d" };
  return `
.kt-doc{--ink:${t.ink};--muted:${t.muted};--line:${t.line};--accent:${t.accent};--soft:${t.soft};--deep:${t.deep};font-family:'Cairo','Tajawal','Segoe UI',sans-serif;color:var(--ink)}
.kt-doc *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.kt-page{position:relative;width:${g.w}mm;height:${g.h}mm;background:#fff;overflow:hidden;page-break-after:always;break-after:page}
.kt-page:last-child{page-break-after:auto;break-after:auto}
.kt-page:before{content:"";position:absolute;top:0;left:0;right:0;height:2.2mm;background:var(--accent)}
.kt-cover:before{display:none}
.kt-run{position:absolute;top:9mm;left:${g.marginX}mm;right:${g.marginX}mm;height:8mm;display:flex;justify-content:space-between;align-items:center;font-size:3mm;color:var(--muted)}
.kt-run b{font-weight:800;color:var(--ink)}
.kt-body{position:absolute;top:${g.top}mm;left:${g.marginX}mm;right:${g.marginX}mm;height:${g.contentH}mm}
.kt-foot{position:absolute;bottom:8mm;left:${g.marginX}mm;right:${g.marginX}mm;height:7mm;display:flex;justify-content:space-between;align-items:center;font-size:3mm;color:var(--muted);border-top:.3mm solid var(--line)}
.kt-foot .n{font-weight:800;color:var(--accent)}
.kt-head{height:${g.headingH - 5}mm;margin-bottom:5mm;display:flex;align-items:center;gap:4mm;background:var(--soft);border-inline-start:1.6mm solid var(--accent);border-radius:1.6mm;padding:0 5mm}
.kt-head .no{font-size:7mm;font-weight:800;line-height:1;color:var(--accent);min-width:10mm}
.kt-head .tt{flex:1;min-width:0}
.kt-head h2{margin:0;font-size:5.6mm;font-weight:800;line-height:1.4;max-height:12mm;overflow:hidden;word-break:break-word}
.kt-head .ct{font-size:3mm;color:var(--muted);line-height:1.4}
.kt-cont{height:${g.contH}mm;display:flex;align-items:center;gap:3mm;font-size:3.4mm;font-weight:700;color:var(--deep)}
.kt-cont:before{content:"";width:8mm;height:.5mm;background:var(--accent)}
.kt-cont i{font-style:normal;font-weight:400;color:var(--muted)}
.kt-row{height:${g.rowH}mm;margin-bottom:${g.rowGap}mm;display:grid;grid-template-columns:repeat(${g.cols},1fr);gap:${g.gap}mm}
.kt-card{display:flex;flex-direction:column;min-width:0;height:${g.rowH}mm;border:.3mm solid var(--line);border-radius:2.4mm;overflow:hidden;background:#fff}
.kt-img{height:${g.imgH}mm;background:#fff;display:flex;align-items:center;justify-content:center;padding:1.5mm}
.kt-img img{width:100%;height:100%;object-fit:contain;display:block}
.kt-img.ph{background:var(--soft)}
.kt-img.ph svg{width:30%;height:30%}
.kt-name{padding:1.2mm 2mm 0;height:${g.nameH}mm;font-size:${g.nameFont}mm;font-weight:700;line-height:1.5;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word;text-align:start}
.kt-price{margin-top:auto;display:flex;align-items:baseline;gap:1.4mm;white-space:nowrap;overflow:hidden;padding:0 2mm;height:${g.priceH}mm;align-items:center;background:var(--soft);border-top:.3mm solid var(--line)}
.kt-price b{font-size:${g.priceFont}mm;font-weight:800;color:var(--accent)}
.kt-price span{font-size:${g.smallFont}mm;color:var(--deep);font-weight:700}
.kt-price em{font-style:normal;font-size:${g.smallFont}mm;color:var(--muted);overflow:hidden;text-overflow:ellipsis}
.kt-cover .blk{position:absolute;top:0;bottom:0;inset-inline-start:0;width:${Math.round(g.w * 0.07)}mm;background:var(--accent)}
.kt-cover .blk2{position:absolute;bottom:0;inset-inline-end:0;width:${Math.round(g.w * 0.3)}mm;height:${Math.round(g.w * 0.3)}mm;background:var(--soft);border-top-left-radius:100%}
.kt-cover .mid{position:absolute;top:${g.h * 0.24}mm;left:${g.w * 0.16}mm;right:${g.w * 0.12}mm;display:flex;flex-direction:column;align-items:center;text-align:center}
.kt-cover .logo{height:${g.w * 0.2}mm;max-width:${g.w * 0.45}mm;display:flex;align-items:center;justify-content:center}
.kt-cover .logo img{max-height:100%;max-width:100%;object-fit:contain}
.kt-cover .wm{font-size:${g.w * 0.07}mm;font-weight:800;line-height:1.3;word-break:break-word;color:var(--accent)}
.kt-cover .sep{width:24mm;height:1mm;background:var(--accent);margin:${g.h * 0.04}mm 0 ${g.h * 0.03}mm;border-radius:1mm}
.kt-cover .ttl{font-size:${g.w * 0.042}mm;font-weight:800;line-height:1.35;word-break:break-word;color:var(--ink)}
.kt-cover .sub{margin-top:5mm;font-size:${g.w * 0.02}mm;color:var(--muted);line-height:1.6}
.kt-cover .meta{margin-top:6mm;font-size:${g.w * 0.0165}mm;color:var(--deep);font-weight:700}
.kt-cover .ctc{position:absolute;bottom:18mm;left:${g.w * 0.16}mm;right:${g.w * 0.12}mm;text-align:center;font-size:3.3mm;color:var(--muted);line-height:1.7;border-top:.3mm solid var(--line);padding-top:4mm}
`;
}

const PLACEHOLDER = `<svg viewBox="0 0 48 48" fill="none" stroke="#b9b2a4" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M24 5 41 14v20L24 43 7 34V14z"/><path d="M7 14l17 9 17-9M24 23v20"/></svg>`;

function card(it: { id?: number | string; name: string; image?: string; unit?: string; price: number }, m: CatalogueMeta, key?: string) {
  const sh = m.style.show;
  const img = !sh.image ? "" : it.image
    ? `<div class="kt-img"><img src="${esc(it.image)}" alt=""></div>`
    : `<div class="kt-img ph">${PLACEHOLDER}</div>`;
  const price = !sh.price ? "" : `<div class="kt-price">${it.price
    ? `<b>${fmtPrice(it.price, m.lang)}</b><span>${esc(m.currency)}</span>${sh.unit && it.unit ? `<em>/ ${esc(it.unit)}</em>` : ""}`
    : `<b>${TXT[m.lang].noPrice}</b>`}</div>`;
  const name = sh.name ? `<div class="kt-name">${esc(it.name)}</div>` : "";
  if (m.interactive) return `<div class="kt-card kt-dnd" data-pid="${esc(it.id)}" data-sec="${esc(key ?? "")}">${img}${name}${price}<button type="button" class="kt-x" data-act="hide" aria-label="${esc(HIDE[m.lang])}" title="${esc(HIDE[m.lang])}">✕</button></div>`;
  return `<div class="kt-card">${img}${name}${price}</div>`;
}

function block(b: PageBlock, m: CatalogueMeta) {
  const t = TXT[m.lang];
  if (b.kind === "heading") {
    const no = String(b.index).padStart(2, "0");
    return `<div class="kt-head${m.interactive ? " kt-dnd-h" : ""}"${m.interactive ? ` data-sec="${esc(b.key ?? "")}"` : ""}><div class="no">${no}</div><div class="tt"><h2>${esc(catLabel(b.category, m.lang))}</h2><div class="ct">${b.count} ${t.products}</div></div><div class="rule"></div></div>`;
  }
  if (b.kind === "continued") return `<div class="kt-cont">${esc(catLabel(b.category, m.lang))} <i>— ${t.cont}</i></div>`;
  return `<div class="kt-row">${b.items.map((i) => card(i, m, b.key)).join("")}</div>`;
}

function cover(m: CatalogueMeta) {
  const t = TXT[m.lang];
  const mark = m.logo
    ? `<div class="logo"><img src="${esc(m.logo)}" alt=""></div>`
    : `<div class="wm">${esc(m.companyName)}</div>`;
  const ctc = [m.address, m.phone, m.email].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");
  const title = (m.style.title || "").trim() || t.catalogue;
  const sub = (m.style.subtitle || "").trim();
  return `<section class="kt-page kt-cover"><div class="blk"></div><div class="blk2"></div>
  <div class="mid">${mark}${m.logo ? `<div style="margin-top:6mm;font-size:5.5mm;font-weight:800">${esc(m.companyName)}</div>` : ""}
  <div class="sep"></div><div class="ttl">${esc(title)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}
  <div class="meta">${esc(m.dateLabel)} &nbsp;·&nbsp; ${m.totalProducts} ${t.products} &nbsp;·&nbsp; ${m.totalCategories} ${t.categories}</div></div>
  ${ctc ? `<div class="ctc">${ctc}</div>` : ""}</section>`;
}

/** The full document body (cover + product pages), one `.kt-page` each. */
export function renderPages(pages: CataloguePage[], m: CatalogueMeta): string[] {
  const t = TXT[m.lang];
  const withCover = m.style.cover;
  const total = pages.length + (withCover ? 1 : 0);
  const out = withCover ? [cover(m)] : [];
  const runTitle = (m.style.title || "").trim() || t.catalogue;
  pages.forEach((p, i) => {
    out.push(`<section class="kt-page"><div class="kt-run"><b>${esc(m.companyName)}</b><span>${esc(runTitle)}</span></div>
    <div class="kt-body">${p.blocks.map((b) => block(b, m)).join("")}</div>
    <div class="kt-foot"><span>${esc((m.style.footer || "").trim() || m.companyName)}</span><span class="n"><bdi dir="ltr">${i + (withCover ? 2 : 1)} / ${total}</bdi></span></div></section>`);
  });
  return out;
}

export const wrapDoc = (inner: string, lang: CatLang) =>
  `<div class="kt-doc" dir="${lang === "ar" ? "rtl" : "ltr"}" lang="${lang}">${inner}</div>`;
