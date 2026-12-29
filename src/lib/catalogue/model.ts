/**
 * Product catalogue (PDF) — pure data model: pricing, category ordering and
 * pagination. No DOM, no database, no React: everything here is deterministic
 * and unit-testable. The Client's existing sales/purchases/stock code is not touched.
 *
 * CONFIDENTIALITY: by default a `CatalogueItem` carries the name, image, unit, category and the
 * SELLING price only. The purchase price ("cost"), stock and reference are carried too but are only
 * PRINTED when the user explicitly switches the matching display option on (all off by default).
 */

export type CatalogueSourceProduct = {
  id?: number;
  name: string;
  image?: string;
  unit?: string;
  category?: string;
  marginNormal?: number;
  firstPurchasePrice?: number;
  lastPurchasePrice?: number;
  stock?: number;
  barcode?: string;
  minStock?: number;
};

export type CatalogueItem = {
  id: number | string;
  name: string;
  image?: string;
  unit?: string;
  /** Selling price (0 = no price defined). */
  price: number;
  /** Optional extras, printed only when the matching display option is on. */
  stock?: number;
  cost?: number;
  sku?: string;
  /** Low-stock limit of this product (badge shown when show.low and stock <= limit). */
  lowAt?: number;
  /** Category label (printed only when show.cat is on; used by product reports). */
  category?: string;
  /** Catalogue-only caption (never stored on the product). */
  note?: string;
};

export type CatalogueSection = {
  /** Catalogue-only main-category heading this section sits under. */
  group?: string;
  /** Stable section key (category name, or c:<id> for a custom section). */
  key?: string;
  /** Category name as stored; "" = products without a category. */
  category: string;
  items: CatalogueItem[];
};

/**
 * Selling price, exactly as the Sales screen computes the standard price:
 * last purchase price (else the first one) + the product's normal margin.
 */
export function sellingPrice(p: CatalogueSourceProduct): number {
  const base = p.lastPurchasePrice ?? p.firstPurchasePrice ?? 0;
  const v = base + (p.marginNormal || 0);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0;
}

const extras = (p: CatalogueSourceProduct) => ({
  stock: typeof p.stock === "number" ? p.stock : undefined,
  cost: p.lastPurchasePrice ?? p.firstPurchasePrice ?? undefined,
  sku: (p.barcode || "").trim() || undefined,
  lowAt: typeof p.minStock === "number" && p.minStock >= 0 ? p.minStock : undefined,
});

/* ---------------------------- category order ---------------------------- */

const CONSUMABLES =
  /consommable|consumable|استهلاك|مستهلك|sauce|fromage|cheese|صلص|جبن|alimentaire|food|مواد غذائية/i;
const PACKAGING = /emballage|packag|تغليف|تعبئة|تغلیف/i;

/** 0 = Consommables, 1 = Emballage, 2 = everything else. */
export function categoryPriority(name: string): 0 | 1 | 2 {
  const n = (name || "").normalize("NFKC");
  if (CONSUMABLES.test(n)) return 0;
  if (PACKAGING.test(n)) return 1;
  return 2;
}

/**
 * Fixed, consistent order: Consommables → Emballage → all other categories
 * alphabetically → products without a category last. Applies the same way to
 * a hand-picked subset of categories.
 */
export function orderCategories(names: string[], locale = "en"): string[] {
  const coll = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  return [...new Set(names)].sort((a, b) => {
    if (!a !== !b) return a ? -1 : 1; // uncategorised ("") always last
    const pa = a ? categoryPriority(a) : 3;
    const pb = b ? categoryPriority(b) : 3;
    return pa - pb || coll.compare(a, b);
  });
}

export type BuildOptions = {
  /** undefined = all categories; otherwise only these (names, "" = uncategorised). */
  categories?: string[];
  /** Keep products that have no selling price (shown without a price). Default false. */
  includeUnpriced?: boolean;
  locale?: string;
};

export function buildSections(products: CatalogueSourceProduct[], opts: BuildOptions = {}): CatalogueSection[] {
  const wanted = opts.categories ? new Set(opts.categories) : null;
  const coll = new Intl.Collator(opts.locale || "en", { sensitivity: "base", numeric: true });
  const groups = new Map<string, CatalogueItem[]>();
  for (const p of products) {
    const cat = (p.category || "").trim();
    if (wanted && !wanted.has(cat)) continue;
    const price = sellingPrice(p);
    if (!price && !opts.includeUnpriced) continue;
    const item: CatalogueItem = { id: p.id ?? p.name, name: (p.name || "").trim(), image: p.image || undefined, unit: (p.unit || "").trim() || undefined, price, ...extras(p) };
    (groups.get(cat) || groups.set(cat, []).get(cat)!).push(item);
  }
  return orderCategories([...groups.keys()], opts.locale).map((category) => ({
    category,
    items: groups.get(category)!.sort((a, b) => coll.compare(a.name, b.name)),
  }));
}

/* --------------------- manual layout (user-controlled) --------------------- */

/**
 * The user's own arrangement of the catalogue. Sections are identified by a key: the category
 * name as stored ("" = uncategorised) or "c:<id>" for a custom section. A product sits in its
 * own category's section unless `placement` moves it elsewhere, so catalogue sections are
 * independent of the operational category (which is never modified).
 * Everything is optional: an empty layout reproduces the automatic order.
 */
export type CatalogueLayout = {
  /** Section keys in display order (keys not listed follow in automatic order). */
  order?: string[];
  /** Custom sections. */
  custom?: { id: string; name: string }[];
  /** productId -> section key (moves a product out of its category's section). */
  placement?: Record<string, string>;
  /** section key -> product ids in display order (ids not listed follow alphabetically). */
  productOrder?: Record<string, (number | string)[]>;
  /** Product ids left out of the catalogue. */
  excluded?: (number | string)[];
  /** Section keys that always start on a new page (user-controlled page breaks). */
  breakBefore?: string[];
  /** Independent, user-managed pages (absent = automatic pagination). Pages belong to this catalogue only. */
  pages?: { id: string; name: string }[];
  /** productId -> page id (products without a valid page flow into trailing automatic pages). */
  pageOf?: Record<string, string>;
  /** Catalogue-only main categories; sections are placed under them with `groupOf`. */
  groups?: { id: string; name: string }[];
  /** section key -> group id. */
  groupOf?: Record<string, string>;
  /** Per-section card look overrides (visual only, no geometry change). */
  sectionStyle?: Record<string, SectionStyle>;
  /** productId -> catalogue-only caption. */
  notes?: Record<string, string>;
  /** Look & layout of the exported document. */
  style?: CatalogueStyle;
};

export type SectionStyle = { border?: CardBorder; bg?: CardBg; align?: "start" | "center" | "end"; fit?: "contain" | "cover" };
export type CardBorder = "none" | "thin" | "medium" | "thick";
export type CardBg = "soft" | "white" | "none";

export const customKey = (id: string) => `c:${id}`;
export const isCustomKey = (k: string) => k.startsWith("c:");

export type LayoutSection = { key: string; title: string; custom: boolean; items: (CatalogueItem & { excluded: boolean })[] };

/** Full arrangement (including excluded products and empty custom sections) for the management UI. */
export function layoutSections(products: CatalogueSourceProduct[], layout: CatalogueLayout = {}, opts: { includeUnpriced?: boolean; locale?: string } = {}): LayoutSection[] {
  const coll = new Intl.Collator(opts.locale || "en", { sensitivity: "base", numeric: true });
  const excluded = new Set((layout.excluded || []).map(String));
  const groups = new Map<string, (CatalogueItem & { excluded: boolean })[]>();
  for (const c of layout.custom || []) groups.set(customKey(c.id), []);
  for (const p of products) {
    const cat = (p.category || "").trim();
    const id = p.id ?? p.name;
    const price = sellingPrice(p);
    if (!price && !opts.includeUnpriced) continue;
    let key = layout.placement?.[String(id)] ?? cat;
    if (isCustomKey(key) && !groups.has(key)) key = cat; // custom section was deleted
    const item = { id, name: (p.name || "").trim(), image: p.image || undefined, unit: (p.unit || "").trim() || undefined, price, ...extras(p), excluded: excluded.has(String(id)) };
    (groups.get(key) || groups.set(key, []).get(key)!).push(item);
  }
  const customName = new Map((layout.custom || []).map((c) => [customKey(c.id), c.name]));
  const autoOrder = orderCategories([...groups.keys()].filter((k) => !isCustomKey(k)), opts.locale);
  const listed = (layout.order || []).filter((k) => groups.has(k));
  const rest = [...autoOrder, ...[...groups.keys()].filter(isCustomKey)].filter((k) => !listed.includes(k));
  return [...listed, ...rest].map((key) => {
    const manual = (layout.productOrder?.[key] || []).map(String);
    const rank = new Map(manual.map((id, i) => [id, i]));
    const items = groups.get(key)!.sort((a, b) => {
      const ra = rank.get(String(a.id)), rb = rank.get(String(b.id));
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return coll.compare(a.name, b.name);
    });
    return { key, title: customName.get(key) ?? key, custom: isCustomKey(key), items: items.map((it) => (layout.notes?.[String(it.id)] ? { ...it, note: layout.notes[String(it.id)] } : it)) };
  });
}

/** Sections that go into the PDF: manual order, excluded products removed, optional category filter. */
export function buildSectionsWithLayout(products: CatalogueSourceProduct[], layout: CatalogueLayout, opts: BuildOptions = {}): CatalogueSection[] {
  const wanted = opts.categories ? new Set(opts.categories) : null;
  return layoutSections(products, layout, opts)
    .filter((s) => s.custom || !wanted || wanted.has(s.key))
    .map((s) => ({ key: s.key, category: s.title, group: layout.groupOf?.[s.key] ? (layout.groups || []).find((g) => g.id === layout.groupOf![s.key])?.name : undefined, items: s.items.filter((i) => !i.excluded).map(({ excluded: _e, ...rest }) => rest) }))
    .filter((s) => s.items.length > 0);
}

/* ------------------------------ style & geometry ------------------------------ */

export type CatalogueStyle = {
  title?: string;
  subtitle?: string;
  format?: "a4" | "a3" | "letter";
  orientation?: "portrait" | "landscape";
  /** Products per row (2-6). */
  cols?: number;
  imageSize?: "s" | "m" | "l";
  textSize?: "s" | "m" | "l";
  spacing?: "compact" | "normal" | "airy";
  theme?: "orange" | "classic";
  cover?: boolean;
  /** Optional footer text printed on every product page (defaults to the company name). */
  footer?: string;
  /** Card look (global defaults; sections may override border/bg/align/fit). */
  cardBorder?: CardBorder;
  cardBorderStyle?: "solid" | "dashed";
  cardBg?: CardBg;
  align?: "start" | "center" | "end";
  fit?: "contain" | "cover";
  imageRatio?: "square" | "tall" | "wide";
  cardPad?: "s" | "m" | "l";
  /** Optional second price = selling price x (1 + p2Pct/100). Negative = discount. */
  p2Pct?: number;
  p2Style?: "stacked" | "inline" | "badge" | "strike";
  p2Label?: string;
  /** A lone last product of a section joins the previous row (smaller cards) instead of starting a new page. */
  mergeTail?: boolean;
  /** Page side margins. */
  margin?: "s" | "m" | "l";
  nameSize?: "s" | "m" | "l";
  priceSize?: "s" | "m" | "l";
  show?: { image?: boolean; name?: boolean; price?: boolean; unit?: boolean; qty?: boolean; cost?: boolean; sku?: boolean; id?: boolean; desc?: boolean; cat?: boolean; price2?: boolean; low?: boolean };
};

export const DEFAULT_STYLE: Required<Omit<CatalogueStyle, "show">> & { show: Required<NonNullable<CatalogueStyle["show"]>> } = {
  title: "", subtitle: "", footer: "", cardBorder: "thin", cardBorderStyle: "solid", cardBg: "soft", align: "start", fit: "contain", imageRatio: "square", cardPad: "m", margin: "m", p2Pct: 10, p2Style: "stacked", p2Label: "", mergeTail: true, nameSize: "m", priceSize: "m", format: "a4", orientation: "portrait", cols: 3, imageSize: "m", textSize: "m",
  spacing: "normal", theme: "orange", cover: true, show: { image: true, name: true, price: true, unit: true, qty: false, cost: false, sku: false, id: false, desc: false, cat: false },
};

export const resolveStyle = (s: CatalogueStyle = {}) => ({
  ...DEFAULT_STYLE, ...s,
  cols: Math.min(6, Math.max(2, Math.round(s.cols || DEFAULT_STYLE.cols))),
  show: { ...DEFAULT_STYLE.show, ...(s.show || {}) },
});
export type ResolvedStyle = ReturnType<typeof resolveStyle>;

const FORMATS = { a4: [210, 297], a3: [297, 420], letter: [215.9, 279.4] } as const;

/** All page measurements (mm). Every block has a fixed height, so pages never overflow. */
export type Geo = {
  w: number; h: number; marginX: number; top: number; bottom: number; contentH: number;
  cols: number; gap: number; cardW: number; imgH: number; nameH: number; priceH: number;
  rowH: number; rowGap: number; headingH: number; contH: number; nameFont: number; priceFont: number; smallFont: number;
  showImage: boolean; showName: boolean; showPrice: boolean; mergeTail: boolean; padMm: number; infoH: number; minScale: number; maxScale: number;
};

export function geometry(style: CatalogueStyle = {}): Geo {
  const st = resolveStyle(style);
  const [bw, bh] = FORMATS[st.format];
  const w = st.orientation === "landscape" ? bh : bw;
  const h = st.orientation === "landscape" ? bw : bh;
  const marginX = Math.round(w * 0.076 * { s: 0.6, m: 1, l: 1.5 }[st.margin] * 10) / 10;
  const top = 24, bottom = 22;
  const sp = { compact: 0.7, normal: 1, airy: 1.4 }[st.spacing];
  const ts = { s: 0.85, m: 1, l: 1.2 }[st.textSize];
  const ir = { s: 0.72, m: 0.98, l: 1.2 }[st.imageSize] * { square: 1, tall: 1.25, wide: 0.78 }[st.imageRatio];
  const gap = 5 * sp, rowGap = 6 * sp;
  const cardW = (w - 2 * marginX - gap * (st.cols - 1)) / st.cols;
  const nameFont = Math.min(6.4, Math.max(2.6, cardW * 0.072 * ts * { s: 0.85, m: 1, l: 1.2 }[st.nameSize]));
  const priceFont = Math.min(9, Math.max(3.2, cardW * 0.1 * ts * { s: 0.85, m: 1, l: 1.2 }[st.priceSize]));
  const smallFont = Math.max(2.2, nameFont * 0.8);
  const imgH = st.show.image ? cardW * ir : 0;
  const nameH = st.show.name ? nameFont * 1.5 * 2 + 1.5 : 0;
  const p2Stack = !!(st.show.price && st.show.price2 && st.p2Style === "stacked");
  const priceH = st.show.price ? priceFont * 1.5 + 0.6 + (p2Stack ? priceFont * 0.85 : 0) : 0;
  const infoLines = (st.show.qty && !st.show.image ? 1 : 0) + (st.show.cost ? 1 : 0) + (st.show.sku ? 1 : 0) + (st.show.desc ? 1 : 0) + (st.show.cat ? 1 : 0) + (st.show.low && !st.show.image ? 1 : 0);
  const infoH = infoLines ? infoLines * smallFont * 1.45 + 1.2 : 0;
  const padMm = { s: 0.8, m: 1.6, l: 2.6 }[st.cardPad];
  const rowH = imgH + nameH + infoH + priceH + (st.show.image ? 2 : 0) + 1 + (padMm - 1.6) * 2;
  // cards may shrink / grow a little per page so that pages end full (image area absorbs the change)
  const minScale = imgH ? Math.max(0.8, (rowH - 0.45 * imgH) / rowH) : 1;
  return {
    w, h, marginX, top, bottom, contentH: h - top - bottom, cols: st.cols, gap, cardW, imgH, nameH, priceH, rowH, rowGap,
    headingH: 20, contH: 11, nameFont, priceFont, smallFont,
    showImage: st.show.image, showName: st.show.name, showPrice: st.show.price, mergeTail: st.mergeTail !== false, padMm, infoH, minScale, maxScale: imgH ? 1.28 : 1,
  };
}

/* ------------------------------ pagination ------------------------------ */

export type PageBlock =
  | { kind: "group"; name: string }
  | { kind: "heading"; category: string; key?: string; index: number; count: number; sub?: boolean }
  | { kind: "continued"; category: string; key?: string }
  | { kind: "row"; items: CatalogueItem[]; key?: string };

/** `scale`: row-height factor for this page (cards stretch/shrink slightly so the page ends full). */
/** Height (mm) of a main-category banner. */
export const GROUP_H = 24;
export type CataloguePage = { blocks: PageBlock[]; scale: number; fill: number; /** manual page id / name (absent for automatic pages) */ id?: string; name?: string; cont?: boolean };

export function paginate(sections: CatalogueSection[], geo: Geo = geometry(), breakBefore: string[] = []): CataloguePage[] {
  const base = paginateWith(sections, geo, breakBefore);
  const last = base[base.length - 1];
  // avoid a nearly empty last page ("widow"): squeeze the cards a little more if that removes a page
  if (base.length > 1 && last && last.fill < 0.3 && geo.imgH) {
    const tight = paginateWith(sections, { ...geo, minScale: Math.max(0.6, (geo.rowH - 0.65 * geo.imgH) / geo.rowH) }, breakBefore);
    if (tight.length < base.length) return tight;
  }
  return base;
}

function paginateWith(sections: CatalogueSection[], geo: Geo, breakBefore: string[]): CataloguePage[] {
  const brk = new Set(breakBefore);
  const pages: CataloguePage[] = [];
  let cur: PageBlock[] = [];
  let fixed = 0, rows = 0;
  let floor = geo.minScale;
  const RELAXED = Math.max(0.6, (geo.rowH - 0.65 * geo.imgH) / geo.rowH);
  // scale at which `f` mm of fixed blocks + `r` rows exactly fill the page
  const sFor = (f: number, r: number) => (r ? (geo.contentH - f - r * geo.rowGap) / (r * geo.rowH) : Infinity);
  const fits = (f: number, r: number, fl = floor) => sFor(f, r) >= fl;
  const flush = () => {
    if (!cur.length) return;
    const natural = (fixed + rows * (geo.rowH + geo.rowGap)) / geo.contentH;
    const fit = sFor(fixed, rows);
    // stretch pages that are mostly full; leave sparse ones (e.g. the last page) at natural size
    const scale = rows ? (natural >= 0.55 || fit < 1 ? Math.min(geo.maxScale, Math.max(floor, fit)) : 1) : 1;
    pages.push({ blocks: cur, scale, fill: Math.min(1, (fixed + rows * (geo.rowH * scale + geo.rowGap)) / geo.contentH) });
    cur = []; fixed = 0; rows = 0; floor = geo.minScale;
  };
  let prevGroup: string | undefined;
  sections.forEach((s, si) => {
    if (!s.items.length) return;
    const newGroup = s.group !== undefined && s.group !== prevGroup;
    prevGroup = s.group;
    const head = geo.headingH + (newGroup ? GROUP_H : 0);
    // a heading is never left alone at the bottom: it needs room for one row too
    if (cur.length && (!fits(fixed + head, rows + 1) || (s.key !== undefined && brk.has(s.key)))) flush();
    if (newGroup) { cur.push({ kind: "group", name: s.group! }); fixed += GROUP_H; }
    cur.push({ kind: "heading", category: s.category, key: s.key, index: si + 1, count: s.items.length, sub: s.group !== undefined });
    fixed += geo.headingH;
    let rowsHere = 0;
    for (let i = 0; i < s.items.length; i += geo.cols) {
      const remaining = Math.ceil((s.items.length - i) / geo.cols);
      if (!fits(fixed, rows + 1)) {
        // widow rule: never leave a single row alone on the next page. Squeeze this page a little more,
        // or hand the last row of this section over so that the next page starts with two rows.
        // The order of the products is never changed — only where the page boundary falls.
        const tail = s.items.length - i;
        const prevRow = cur[cur.length - 1];
        if (geo.mergeTail && remaining === 1 && tail === 1 && geo.cols >= 2 && rowsHere >= 1 && prevRow && prevRow.kind === "row" && prevRow.key === s.key && prevRow.items.length === geo.cols) {
          // the last product(s) of the section join the previous row (narrower cards) instead of being pushed alone to a new page; order unchanged
          prevRow.items = [...prevRow.items, ...s.items.slice(i)];
          break;
        }
        if (remaining === 1 && fits(fixed, rows + 1, RELAXED)) { floor = RELAXED; }
        else {
          if (remaining === 1 && rowsHere >= 2) {
            const last = cur.pop() as PageBlock & { kind: "row" };
            rows--; rowsHere--; i -= geo.cols;
            flush();
            cur.push({ kind: "continued", category: s.category, key: s.key }); fixed += geo.contH;
            cur.push(last); rows++; rowsHere++; i += geo.cols;
            // the current row (the one that did not fit) follows on this new page
            cur.push({ kind: "row", items: s.items.slice(i, i + geo.cols), key: s.key }); rows++; rowsHere++;
            continue;
          }
          flush();
          cur.push({ kind: "continued", category: s.category, key: s.key });
          fixed += geo.contH;
        }
      }
      cur.push({ kind: "row", items: s.items.slice(i, i + geo.cols), key: s.key });
      rows++; rowsHere++;
    }
  });
  flush();
  return pages;
}

/* ------------------- direct manipulation (drag & drop in the preview) ------------------- */

const moveInList = <T,>(arr: T[], item: T, beforeItem: T | null): T[] => {
  const rest = arr.filter((x) => x !== item);
  const at = beforeItem === null ? -1 : rest.indexOf(beforeItem);
  if (at < 0) rest.push(item); else rest.splice(at, 0, item);
  return rest;
};

/** Drop a product into `targetKey`, before `beforeId` (null = at the end). The product's real category is never touched. */
export function moveProductInLayout(products: CatalogueSourceProduct[], layout: CatalogueLayout, id: number | string, targetKey: string, beforeId: number | string | null, opts: { includeUnpriced?: boolean; locale?: string } = {}): CatalogueLayout {
  const secs = layoutSections(products, layout, opts);
  const target = secs.find((s) => s.key === targetKey);
  const ids = (target?.items.map((i) => String(i.id)) || []).filter((v) => v !== String(id));
  const at = beforeId === null ? -1 : ids.indexOf(String(beforeId));
  if (at < 0) ids.push(String(id)); else ids.splice(at, 0, String(id));
  const own = products.find((p) => String(p.id ?? p.name) === String(id));
  const placement = { ...(layout.placement || {}) };
  if (own && (own.category || "").trim() === targetKey) delete placement[String(id)]; else placement[String(id)] = targetKey;
  const productOrder: Record<string, (number | string)[]> = {};
  for (const [k, v] of Object.entries(layout.productOrder || {})) productOrder[k] = v.filter((x) => String(x) !== String(id));
  // freeze the whole target order so the dropped position is exact
  productOrder[targetKey] = ids;
  return { ...layout, placement, productOrder };
}

/** Move a whole section before `beforeKey` (null = last). */
export function moveSectionInLayout(products: CatalogueSourceProduct[], layout: CatalogueLayout, key: string, beforeKey: string | null, opts: { includeUnpriced?: boolean; locale?: string } = {}): CatalogueLayout {
  const keys = layoutSections(products, layout, opts).map((s) => s.key);
  return { ...layout, order: moveInList(keys, key, beforeKey) };
}

/** Show / hide every product of a section at once (never deletes anything). */
export function setSectionVisible(products: CatalogueSourceProduct[], layout: CatalogueLayout, key: string, visible: boolean, opts: { includeUnpriced?: boolean; locale?: string } = {}): CatalogueLayout {
  const sec = layoutSections(products, layout, opts).find((s) => s.key === key);
  const ids = new Set((sec?.items || []).map((i) => String(i.id)));
  const ex = new Set((layout.excluded || []).map(String));
  for (const id of ids) visible ? ex.delete(id) : ex.add(id);
  return { ...layout, excluded: [...ex] };
}
