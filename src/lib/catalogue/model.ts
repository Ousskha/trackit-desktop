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
