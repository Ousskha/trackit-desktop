/**
 * Product catalogue (PDF) — pure data model: pricing, category ordering and
 * pagination. No DOM, no database, no React: everything here is deterministic
 * and unit-testable. The Client's existing sales/purchases/stock code is not touched.
 *
 * CONFIDENTIALITY: a `CatalogueItem` only ever carries the name, image, unit,
 * category and the SELLING price. Purchase prices, margins and stock levels are
 * read to compute the selling price and then dropped — they never reach the output.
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
};

export type CatalogueItem = {
  id: number | string;
  name: string;
  image?: string;
  unit?: string;
  /** Selling price (0 = no price defined). */
  price: number;
};

export type CatalogueSection = {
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
    const item: CatalogueItem = { id: p.id ?? p.name, name: (p.name || "").trim(), image: p.image || undefined, unit: (p.unit || "").trim() || undefined, price };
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
};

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
    const item = { id, name: (p.name || "").trim(), image: p.image || undefined, unit: (p.unit || "").trim() || undefined, price, excluded: excluded.has(String(id)) };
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
    return { key, title: customName.get(key) ?? key, custom: isCustomKey(key), items };
  });
}

/** Sections that go into the PDF: manual order, excluded products removed, optional category filter. */
export function buildSectionsWithLayout(products: CatalogueSourceProduct[], layout: CatalogueLayout, opts: BuildOptions = {}): CatalogueSection[] {
  const wanted = opts.categories ? new Set(opts.categories) : null;
  return layoutSections(products, layout, opts)
    .filter((s) => s.custom || !wanted || wanted.has(s.key))
    .map((s) => ({ category: s.title, items: s.items.filter((i) => !i.excluded).map(({ excluded: _e, ...rest }) => rest) }))
    .filter((s) => s.items.length > 0);
}

/* ------------------------------ pagination ------------------------------ */

/** A4 portrait, millimetres. Every block has a fixed height, so pages never overflow. */
export const PAGE = {
  w: 210,
  h: 297,
  marginX: 16,
  top: 24, // running header
  bottom: 22, // footer
  cols: 3,
  gap: 5,
  rowH: 72,
  rowGap: 6,
  headingH: 20,
  contH: 11, // small "continued" heading on a following page
} as const;
export const CONTENT_H = PAGE.h - PAGE.top - PAGE.bottom;

export type PageBlock =
  | { kind: "heading"; category: string; index: number; count: number }
  | { kind: "continued"; category: string }
  | { kind: "row"; items: CatalogueItem[] };

export type CataloguePage = { blocks: PageBlock[] };

export function paginate(sections: CatalogueSection[]): CataloguePage[] {
  const pages: CataloguePage[] = [];
  let cur: CataloguePage = { blocks: [] };
  let y = 0;
  const flush = () => {
    if (cur.blocks.length) pages.push(cur);
    cur = { blocks: [] };
    y = 0;
  };
  const step = PAGE.rowH + PAGE.rowGap;
  sections.forEach((s, si) => {
    if (!s.items.length) return;
    // a heading is never left alone at the bottom: it needs room for one row too
    if (y > 0 && y + PAGE.headingH + PAGE.rowH > CONTENT_H) flush();
    cur.blocks.push({ kind: "heading", category: s.category, index: si + 1, count: s.items.length });
    y += PAGE.headingH;
    for (let i = 0; i < s.items.length; i += PAGE.cols) {
      if (y + PAGE.rowH > CONTENT_H) {
        flush();
        cur.blocks.push({ kind: "continued", category: s.category });
        y += PAGE.contH;
      }
      cur.blocks.push({ kind: "row", items: s.items.slice(i, i + PAGE.cols) });
      y += step;
    }
  });
  flush();
  return pages;
}
