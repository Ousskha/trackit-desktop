import { type CataloguePage, type PageBlock, type Geo, type ResolvedStyle, type SectionStyle, GROUP_H } from "./model";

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
  /** Default low-stock limit (settings) for products without their own limit. */
  lowDefault?: number;
  /** Product photos for the cover collage (selected products, spread over the sections). */
  collage?: string[];
  /** Page geometry (used to centre incomplete rows). */
  geo?: Geo;
  /** Per-section card look overrides. */
  sectionStyle?: Record<string, SectionStyle>;
  style: ResolvedStyle;
  /** Preview only: adds drag handles / hide buttons / data attributes. Never set for PDF and print. */
  interactive?: boolean;
};

const TXT: Record<CatLang, Record<string, string>> = {
  ar: { catalogue: "كتالوج المنتجات", products: "منتج", categories: "صنف", uncategorized: "منتجات أخرى", cont: "تابع", page: "صفحة", of: "من", noPrice: "—", stock: "المخزون", cost: "الشراء", cat: "الصنف", sku: "المرجع", thanks: "شكرا لثقتكم", reach: "للطلب والاستفسار" },
  fr: { catalogue: "Catalogue produits", products: "produits", categories: "catégories", uncategorized: "Autres produits", cont: "suite", page: "Page", of: "sur", noPrice: "—", stock: "Stock", cost: "Achat", cat: "Catégorie", sku: "Réf.", thanks: "Merci de votre confiance", reach: "Commandes & renseignements" },
  en: { catalogue: "Product catalogue", products: "products", categories: "categories", uncategorized: "Other products", cont: "continued", page: "Page", of: "of", noPrice: "—", stock: "Stock", cost: "Cost", cat: "Category", sku: "SKU", thanks: "Thank you for your trust", reach: "Orders & enquiries" },
};
const LOWT: Record<CatLang, { low: string; out: string }> = { ar: { low: "مخزون ضعيف", out: "نفد" }, fr: { low: "Stock bas", out: "Rupture" }, en: { low: "Low stock", out: "Out of stock" } };
const HIDE: Record<CatLang, string> = { ar: "إخفاء", fr: "Masquer", en: "Hide" };
const MOVE: Record<CatLang, string> = { ar: "نقل: اضغط ثم اختر المكان، أو اسحب", fr: "Déplacer : touchez puis choisissez l'endroit, ou glissez", en: "Move: tap then choose the spot, or drag" };
const GRIP = `<svg viewBox="0 0 12 12" width="60%" height="60%" aria-hidden="true"><g fill="currentColor"><circle cx="3.5" cy="2.5" r="1.2"/><circle cx="8.5" cy="2.5" r="1.2"/><circle cx="3.5" cy="6" r="1.2"/><circle cx="8.5" cy="6" r="1.2"/><circle cx="3.5" cy="9.5" r="1.2"/><circle cx="8.5" cy="9.5" r="1.2"/></g></svg>`;
const mvBtn = (l: CatLang) => `<button type="button" class="kt-mv" data-act="move" aria-label="${esc(MOVE[l])}" title="${esc(MOVE[l])}">${GRIP}</button>`;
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
    ? { ink: "#1d2027", muted: "#6f7480", line: "#f3d9b8", accent: "#f28c1e", soft: "#fff4e4", deep: "#d9700b", light: "#f7a548" }
    : { ink: "#171b26", muted: "#7b7f8a", line: "#e6e1d8", accent: "#9a7b4f", soft: "#f6f3ee", deep: "#7d633d", light: "#b89a6c" };
  const W = g.w, H = g.h;
  return `
.kt-doc{--ink:${t.ink};--muted:${t.muted};--line:${t.line};--accent:${t.accent};--soft:${t.soft};--deep:${t.deep};--light:${t.light};font-family:'Cairo','Tajawal','Segoe UI',sans-serif;color:var(--ink)}
.kt-doc *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.kt-page{position:relative;width:${W}mm;height:${H}mm;background:#fff;overflow:hidden;page-break-after:always;break-after:page}
.kt-page:last-child{page-break-after:auto;break-after:auto}
.kt-page:before{content:"";position:absolute;top:0;left:0;right:0;height:3mm;background:linear-gradient(90deg,var(--deep),var(--light))}
.kt-cover:before{display:none}
.kt-run{position:absolute;top:8.5mm;left:${g.marginX}mm;right:${g.marginX}mm;height:8mm;display:flex;justify-content:space-between;align-items:center;font-size:3.2mm;color:var(--muted)}
.kt-run b{font-weight:800;color:var(--deep);letter-spacing:.2mm}
.kt-body{--rs:1;position:absolute;top:${g.top}mm;left:${g.marginX}mm;right:${g.marginX}mm;height:${g.contentH}mm;display:flex;flex-direction:column}
.kt-foot{position:absolute;bottom:7mm;left:${g.marginX}mm;right:${g.marginX}mm;height:7mm;display:flex;justify-content:space-between;align-items:center;font-size:3.1mm;color:var(--muted);border-top:.4mm solid var(--line)}
.kt-foot .n{font-weight:800;color:#fff;background:var(--accent);border-radius:3mm;padding:.4mm 3mm}
.kt-head{flex:none;height:${g.headingH - 5}mm;margin-bottom:5mm;display:flex;align-items:center;gap:4mm;background:linear-gradient(100deg,var(--light),var(--deep));border-radius:2.2mm;padding:0 5mm;color:#fff;box-shadow:0 .6mm 1.6mm rgba(217,112,11,.25)}
.kt-head .no{font-size:5.6mm;font-weight:800;line-height:1;min-width:11mm;height:11mm;border-radius:50%;background:rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center}
.kt-head .tt{flex:1;min-width:0}
.kt-head h2{margin:0;font-size:6mm;font-weight:800;line-height:1.35;max-height:12mm;overflow:hidden;word-break:break-word}
.kt-head .ct{font-size:3.1mm;opacity:.92;line-height:1.3}
.kt-cont{flex:none;height:${g.contH}mm;display:flex;align-items:center;gap:3mm;font-size:3.6mm;font-weight:800;color:var(--deep)}
.kt-cont:before{content:"";width:8mm;height:.7mm;background:var(--accent);border-radius:1mm}
.kt-cont i{font-style:normal;font-weight:400;color:var(--muted)}
.kt-row{flex:none;height:calc(${g.rowH}mm * var(--rs));margin-bottom:${g.rowGap}mm;display:grid;grid-template-columns:repeat(${g.cols},1fr);gap:${g.gap}mm}
.kt-row.part{display:flex;justify-content:center}
.kt-row.part .kt-card{flex:0 0 ${g.cardW}mm;width:${g.cardW}mm}
.kt-card{position:relative;display:flex;flex-direction:column;min-width:0;height:100%;border:var(--bd,.35mm) var(--bds,solid) var(--line);border-radius:3mm;overflow:hidden;background:var(--cbg,var(--soft));padding:${g.padMm}mm ${g.padMm}mm ${g.padMm - 0.2}mm;box-shadow:0 .5mm 1.4mm rgba(0,0,0,.06)}
.kt-img{position:relative;flex:1 1 0;min-height:0;background:#fff;border-radius:2.2mm;display:flex;align-items:center;justify-content:center;padding:1.2mm}
.kt-img img{width:100%;height:100%;object-fit:var(--fit,contain);display:block;-webkit-user-drag:none;user-select:none;border-radius:1.4mm}
.kt-img.ph svg{width:30%;height:30%}
.kt-id,.kt-qty{position:absolute;top:1.4mm;min-width:6mm;height:5mm;padding:0 1.6mm;border-radius:1.4mm;background:#fff;border:.3mm solid var(--line);font-size:${g.smallFont}mm;font-weight:700;color:var(--muted);display:flex;align-items:center;justify-content:center;line-height:1}
.kt-qty{inset-inline-start:1.4mm;color:var(--ink)}
.kt-low{position:absolute;bottom:1.4mm;inset-inline-end:1.4mm;max-width:92%;padding:.5mm 1.8mm;border-radius:1.4mm;font-size:${g.smallFont}mm;font-weight:800;line-height:1.3;color:#fff;background:#d97706;white-space:nowrap;overflow:hidden}
.kt-low.out{background:#b91c1c}
.kt-info .kt-low{position:static;display:inline-block}
.kt-id{top:auto;bottom:1.4mm;inset-inline-start:1.4mm}
.kt-name{flex:none;padding:1.4mm 1mm 0;height:${g.nameH}mm;font-size:${g.nameFont}mm;font-weight:700;line-height:1.5;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word;text-align:var(--al,start)}
.kt-price{flex:none;display:flex;align-items:baseline;justify-content:var(--jc,flex-start);gap:1.2mm;white-space:nowrap;overflow:hidden;padding:0 1mm;height:${g.priceH}mm}
.kt-price b{font-size:${g.priceFont}mm;font-weight:800;color:var(--deep)}
.kt-price span{font-size:${g.priceFont * 0.7}mm;color:var(--deep);font-weight:700}
.kt-price.st{flex-direction:column;align-items:var(--jc,flex-start);justify-content:flex-start;gap:0}
.kt-p1{display:flex;align-items:baseline;gap:1.2mm;white-space:nowrap;max-width:100%;overflow:hidden}
.kt-p2{flex:none;max-width:100%;font-size:${g.priceFont * 0.62}mm;color:var(--muted);font-weight:700;overflow:hidden;white-space:nowrap}
.kt-p2 b{font-size:inherit;font-weight:700;color:var(--ink)}
.kt-p2 span{font-size:inherit}
.kt-p2 i,.p2i i{font-style:normal;font-size:.85em;color:var(--muted)}
.p2i{font-size:${g.smallFont}mm;color:var(--ink);font-weight:700}
.p2i b{font-size:inherit;color:var(--ink)}
.p2b{background:var(--deep);color:#fff;border-radius:3mm;padding:.2mm 1.6mm;font-size:${g.smallFont}mm;font-weight:700}
.p2s{font-size:${g.smallFont}mm;color:var(--muted);text-decoration:line-through;margin-inline-end:.4mm}
.kt-price em{font-style:normal;font-size:${g.smallFont}mm;color:var(--muted);overflow:hidden;text-overflow:ellipsis}
.kt-info{flex:none;padding:0 1mm;font-size:${g.smallFont}mm;line-height:1.45;color:var(--muted);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:var(--al,start)}
.kt-info b{color:var(--ink);font-weight:700}
.kt-group{flex:none;height:${GROUP_H - 4}mm;margin-bottom:4mm;display:flex;align-items:center;gap:4mm;background:var(--ink);color:#fff;border-radius:2.2mm;padding:0 5mm;overflow:hidden}
.kt-group .bar{width:2.2mm;align-self:stretch;margin:2.5mm 0;border-radius:1mm;background:linear-gradient(180deg,var(--light),var(--deep))}
.kt-group h1{margin:0;font-size:8.2mm;font-weight:800;letter-spacing:.3mm;line-height:1.2;overflow:hidden;max-height:16mm}
.kt-head.sub{background:var(--soft);color:var(--ink);box-shadow:none;border:.35mm solid var(--line)}
.kt-head.sub .no{background:var(--accent);color:#fff}.kt-head.sub .ct{color:var(--muted);opacity:1}
.kt-note{font-style:italic}
.kt-end{flex:1 1 0;min-height:0;margin-top:${g.rowGap}mm;border-radius:3mm;background:linear-gradient(120deg,var(--deep),var(--light));color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:2mm;padding:4mm;overflow:hidden}
.kt-end .a{font-size:6.4mm;font-weight:800}.kt-end .b{font-size:3.6mm;opacity:.92}.kt-end .c{font-size:4mm;font-weight:700;margin-top:1mm}
/* cover */
.kt-cover{background:#fff}
.kt-cover .logo{position:absolute;top:${H * 0.07}mm;left:${W * 0.15}mm;width:${W * 0.7}mm;height:${H * 0.22}mm;display:flex;align-items:center;justify-content:center}
.kt-cover .logo img{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;object-position:center center}
.kt-cover .wm{position:absolute;top:${H * 0.07}mm;left:${W * 0.07}mm;width:${W * 0.86}mm;height:${H * 0.22}mm;display:flex;align-items:center;justify-content:center;text-align:center;font-size:${W * 0.1}mm;font-weight:800;line-height:1.1;color:var(--ink);letter-spacing:.4mm;overflow:hidden}
.kt-cover .band{position:absolute;left:0;right:0;top:${H * 0.325}mm;height:${H * 0.15}mm;background:linear-gradient(100deg,var(--deep),var(--light));clip-path:polygon(0 0,100% 6%,100% 100%,0 94%);display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 ${W * 0.07}mm;color:#fff}
.kt-cover .ttl{font-size:${W * 0.066}mm;font-weight:800;line-height:1.2;word-break:break-word}
.kt-cover .sub{margin-top:2mm;font-size:${W * 0.027}mm;opacity:.95;line-height:1.4}
.kt-cover .col{position:absolute;left:0;right:0;top:${H * 0.5}mm;height:${H * 0.37}mm}
.kt-cover .col .ph{position:absolute;background:#fff;border:.35mm solid var(--line);border-radius:3.4mm;box-shadow:0 1.2mm 3.4mm rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;padding:2.4mm;box-sizing:border-box}
.kt-cover .col .ph img{max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain}
.kt-cover .bar{position:absolute;left:0;right:0;bottom:0;height:${H * 0.115}mm;background:linear-gradient(100deg,var(--deep),var(--light));color:#fff;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2.2mm;padding:0 ${W * 0.05}mm}
.kt-cover .bar .meta{display:none;font-size:${W * 0.017}mm;opacity:.92;font-weight:700;letter-spacing:.2mm}
.kt-cover .bar .ct{display:flex;flex-wrap:wrap;justify-content:center;gap:2mm ${W * 0.035}mm;font-size:${W * 0.0215}mm;font-weight:700}
.kt-cover .bar .ct span{display:inline-flex;align-items:center;gap:1.6mm}
.kt-cover .bar svg{width:${W * 0.024}mm;height:${W * 0.024}mm;stroke:#fff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
`;
}

const PLACEHOLDER = `<svg viewBox="0 0 48 48" fill="none" stroke="#b9b2a4" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M24 5 41 14v20L24 43 7 34V14z"/><path d="M7 14l17 9 17-9M24 23v20"/></svg>`;

function card(it: { id?: number | string; name: string; image?: string; unit?: string; price: number; stock?: number; cost?: number; sku?: string; category?: string; lowAt?: number }, m: CatalogueMeta, key?: string) {
  const sh = m.style.show;
  // top corner of the photo, exactly like the in-app product card: the QUANTITY in stock. The internal product number is opt-in only.
  const qtyChip = sh.qty && typeof it.stock === "number" ? `<span class="kt-qty"><bdi dir="ltr">${it.stock.toLocaleString(LOCALE[m.lang])}</bdi></span>` : "";
  const lowState: "" | "low" | "out" = sh.low && typeof it.stock === "number" ? (it.stock <= 0 ? "out" : it.stock <= (it.lowAt ?? m.lowDefault ?? 5) ? "low" : "") : "";
  const lowChip = lowState && sh.image ? `<span class="kt-low ${lowState}">${esc(LOWT[m.lang][lowState])}</span>` : "";
  const idChip = lowChip + qtyChip + "";
  const img = !sh.image ? "" : it.image
    ? `<div class="kt-img">${idChip}<img src="${esc(it.image)}" alt="" draggable="false"></div>`
    : `<div class="kt-img ph">${idChip}${PLACEHOLDER}</div>`;
  const pct = Number(m.style.p2Pct) || 0, p2s = m.style.p2Style || "stacked";
  const p2v = it.price ? Math.round(it.price * (1 + pct / 100) * 100) / 100 : 0;
  const p2lab = (m.style.p2Label || "").trim() || `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)}%`;
  const p2 = sh.price2 && it.price ? { stacked: `<div class="kt-p2"><i>${esc(p2lab)}</i> <b>${fmtPrice(p2v, m.lang)}</b> <span>${esc(m.currency)}</span></div>`, inline: `<span class="p2i"><i>${esc(p2lab)}</i> <b>${fmtPrice(p2v, m.lang)}</b></span>`, badge: `<span class="p2b">${esc(p2lab)} · ${fmtPrice(p2v, m.lang)}</span>`, strike: `<s class="p2s">${fmtPrice(p2v, m.lang)}</s>` }[p2s] : "";
  const price = !sh.price ? "" : `<div class="kt-price${p2s === "stacked" && p2 ? " st" : ""}">${it.price
    ? (p2s === "stacked" && p2 ? `<div class="kt-p1">` : "") + `${p2s === "strike" ? p2 : ""}<b>${fmtPrice(it.price, m.lang)}</b><span>${esc(m.currency)}</span>${sh.unit && it.unit ? `<em>/ ${esc(it.unit)}</em>` : ""}${p2s === "inline" || p2s === "badge" ? p2 : ""}` + (p2s === "stacked" && p2 ? `</div>${p2}` : "")
    : `<b>${TXT[m.lang].noPrice}</b>`}</div>`;
  const secSt = (key !== undefined && m.sectionStyle?.[key]) || {};
  const bdKey = secSt.border ?? m.style.cardBorder ?? "thin";
  const bd = { none: 0, thin: 0.35, medium: 0.7, thick: 1.2 }[bdKey];
  const bgKey = secSt.bg ?? m.style.cardBg ?? "soft";
  const bg = { soft: "var(--soft)", white: "#fff", none: "transparent" }[bgKey];
  const al = secSt.align ?? m.style.align ?? "start";
  const jc = { start: "flex-start", center: "center", end: "flex-end" }[al];
  const fit = secSt.fit ?? m.style.fit ?? "contain";
  const cstyle = `--bd:${bd}mm;--bds:${m.style.cardBorderStyle === "dashed" ? "dashed" : "solid"};--cbg:${bg};--al:${al};--jc:${jc};--fit:${fit}`;
  const name = sh.name ? `<div class="kt-name">${esc(it.name)}</div>` : "";
  const T = TXT[m.lang];
  const info = [
    sh.sku && it.sku ? `${T.sku} <b>${esc(it.sku)}</b>` : sh.sku ? "&nbsp;" : "",
    sh.cat ? `${T.cat} <b>${it.category ? esc(catLabel(it.category, m.lang)) : "—"}</b>` : "",
    sh.qty && !sh.image ? `${T.stock} <b>${typeof it.stock === "number" ? `<bdi dir="ltr">${it.stock.toLocaleString(LOCALE[m.lang])}</bdi>${sh.unit && it.unit ? " " + esc(it.unit) : ""}` : "—"}</b>` : "",
    lowState && !sh.image ? `<span class="kt-low ${lowState}">${esc(LOWT[m.lang][lowState])}</span>` : "",
    sh.cost ? `${T.cost} <b>${typeof it.cost === "number" ? `<bdi dir="ltr">${fmtPrice(it.cost, m.lang)}</bdi> ${esc(m.currency)}` : "—"}</b>` : "",
    sh.desc ? (it.note ? `<span class="kt-note">${esc(it.note)}</span>` : "&nbsp;") : "",
  ].filter(Boolean).map((x) => `<div class="kt-info">${x}</div>`).join("");
  if (m.interactive) return `<div class="kt-card kt-dnd" style="${cstyle}" data-pid="${esc(it.id)}" data-sec="${esc(key ?? "")}">${img}${name}${price}${info}<button type="button" class="kt-x" data-act="hide" aria-label="${esc(HIDE[m.lang])}" title="${esc(HIDE[m.lang])}">✕</button>${mvBtn(m.lang)}</div>`;
  return `<div class="kt-card" style="${cstyle}">${img}${name}${price}${info}</div>`;
}

function block(b: PageBlock, m: CatalogueMeta) {
  const t = TXT[m.lang];
  if (b.kind === "group") return `<div class="kt-group"><span class="bar"></span><h1>${esc(catLabel(b.name, m.lang))}</h1></div>`;
  if (b.kind === "heading") {
    const no = String(b.index).padStart(2, "0");
    return `<div class="kt-head${b.sub ? " sub" : ""}${m.interactive ? " kt-dnd-h" : ""}"${m.interactive ? ` data-sec="${esc(b.key ?? "")}"` : ""}><div class="no">${no}</div><div class="tt"><h2>${esc(catLabel(b.category, m.lang))}</h2><div class="ct">${b.count} ${t.products}</div></div><div class="rule"></div>${m.interactive ? mvBtn(m.lang) : ""}</div>`;
  }
  if (b.kind === "continued") return `<div class="kt-cont">${esc(catLabel(b.category, m.lang))} <i>— ${t.cont}</i></div>`;
  const part = b.items.length < (m.geo?.cols ?? b.items.length);
  const over = b.items.length > m.geo.cols ? ` style="grid-template-columns:repeat(${b.items.length},1fr)"` : "";
  return `<div class="kt-row${part ? " part" : ""}"${over}>${b.items.map((i) => card(i, m, b.key)).join("")}</div>`;
}

const ICON = {
  phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
};

function cover(m: CatalogueMeta) {
  const t = TXT[m.lang];
  const mark = m.logo
    ? `<div class="logo"><img src="${esc(m.logo)}" alt=""></div>`
    : `<div class="wm">${esc(m.companyName)}</div>`;
  const title = (m.style.title || "").trim() || t.catalogue;
  const sub = (m.style.subtitle || "").trim();
  const imgs = (m.collage || []).slice(0, 8);
  const PW = m.geo?.w ?? 210, PH = m.geo?.h ?? 297;
  // overlapping photo cards in two staggered rows (back row, front row); photos are shown whole (contain), never cut
  const n = imgs.length, r1 = Math.ceil(n / 2), r2 = n - r1, areaH = PH * 0.37, availW = PW * 0.8;
  const side = Math.min(areaH / (r2 ? 1.5 : 1.05), availW / (r1 > 1 ? 1 + (r1 - 1) * 0.72 : 1), PH * 0.2);
  const rowXs = (k: number, off: number) => { const step = k > 1 ? Math.min((availW - side) / (k - 1), side * 0.8) : 0; const tot = side + step * (k - 1); const x0 = (PW - tot) / 2 + off; return Array.from({ length: k }, (_, i) => x0 + step * i); };
  const shiftB = r1 > 1 ? Math.min(side * 0.4, (availW - side) / (r1 - 1) / 2) : 0;
  const xs = [...rowXs(r1, r2 ? -shiftB / 2 : 0), ...(r2 ? rowXs(r2, shiftB / 2 + (r1 > r2 ? side * 0.1 : 0)) : [])];
  const blockH = side * (r2 ? 1.42 : 1);
  const y0 = (areaH - blockH) / 2;
  const collage = n
    ? `<div class="col">${imgs.map((i, k) => { const back = k < r1; const y = y0 + (back ? 0 : side * 0.42); const rot = (k % 2 ? 1 : -1) * (back ? 3 : 4.5) + (k % 3) - 1; return `<div class="ph" style="left:${xs[k].toFixed(2)}mm;top:${y.toFixed(2)}mm;width:${side.toFixed(2)}mm;height:${side.toFixed(2)}mm;transform:rotate(${rot}deg);z-index:${back ? 1 : 2}"><img src="${esc(i)}" alt=""></div>`; }).join("")}</div>`
    : "";
  const ct = [
    m.phone ? `<span>${ICON.phone}<bdi dir="ltr">${esc(m.phone)}</bdi></span>` : "",
    m.email ? `<span>${ICON.mail}<bdi dir="ltr">${esc(m.email)}</bdi></span>` : "",
    m.address ? `<span>${ICON.pin}${esc(m.address)}</span>` : "",
  ].filter(Boolean).join("");
  return `<section class="kt-page kt-cover">${mark}
  <div class="band"><div class="ttl">${esc(title)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</div>
  ${collage}
  <div class="bar">${ct ? `<div class="ct">${ct}</div>` : ""}</div></section>`;
}

/** The full document body (cover + product pages), one `.kt-page` each. */
export function renderPages(pages: CataloguePage[], m: CatalogueMeta): string[] {
  const t = TXT[m.lang];
  const withCover = m.style.cover;
  const total = pages.length + (withCover ? 1 : 0);
  const out = withCover ? [cover(m)] : [];
  const runTitle = (m.style.title || "").trim() || t.catalogue;
  const ctc = [m.phone, m.email, m.address].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");
  pages.forEach((p, i) => {
    // the last page is closed with a branded panel when it would otherwise end half empty (never in the interactive preview)
    const end = i === pages.length - 1 && p.fill < 0.88
      ? `<div class="kt-end"><div class="a">${esc(t.thanks)}</div><div class="b">${esc(t.reach)}</div>${ctc ? `<div class="c">${ctc}</div>` : ""}<div class="b">${esc(m.companyName)}</div></div>` : "";
    out.push(`<section class="kt-page"${m.interactive && p.id !== undefined ? ` data-mpage="${esc(p.id)}"` : ""}><div class="kt-run"><b>${esc(m.companyName)}</b><span>${esc(runTitle)}${p.name ? ` · ${esc(p.name)}${p.cont ? " …" : ""}` : ""}</span></div>
    <div class="kt-body" style="--rs:${p.scale.toFixed(4)}">${p.blocks.map((b) => block(b, m)).join("")}${end}</div>
    <div class="kt-foot"><span>${esc((m.style.footer || "").trim() || m.companyName)}</span><span class="n"><bdi dir="ltr">${i + (withCover ? 2 : 1)} / ${total}</bdi></span></div></section>`);
  });
  return out;
}

export const wrapDoc = (inner: string, lang: CatLang) =>
  `<div class="kt-doc" dir="${lang === "ar" ? "rtl" : "ltr"}" lang="${lang}">${inner}</div>`;
