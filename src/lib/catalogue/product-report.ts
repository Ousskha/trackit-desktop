/**
 * Product Report — selection, filters, display options and saved configurations (pure, no DOM/DB).
 * It builds ordinary CatalogueSections so the SAME renderer as the Catalogue draws preview and PDF.
 * Saved configurations live in the existing settings row (`settings.productReports`): no schema change.
 */
import { orderCategories, sellingPrice, type CatalogueSection, type CatalogueSourceProduct, type CatalogueStyle } from "./model";

export type PriceBasis = "sale" | "purchase";
export type StockFilter = "all" | "in" | "low" | "out";
export type PricesMode = "sale" | "purchase" | "both" | "none";

export type ProductReportConfig = {
  /** all products | only the ticked categories | only the ticked products | categories + individually ticked products (mixed). */
  mode: "all" | "categories" | "products" | "mixed";
  categories: string[];
  productIds: string[];
  basis: PriceBasis;
  min?: number;
  max?: number;
  stock: StockFilter;
  prices: PricesMode;
  show: { image: boolean; name: boolean; sku: boolean; cat: boolean; unit: boolean; qty: boolean; desc: boolean; low: boolean };
  /** Optional second price = selling price x (1 + p2Pct/100), only when a selling price is shown. */
  p2: boolean;
  /** Report-only captions (productId -> text). The product database has no description field; these are stored in the saved configuration only. */
  notes: Record<string, string>;
  /** One heading per category (true) or one flat list (false). */
  groupByCategory: boolean;
  style: Pick<CatalogueStyle, "format" | "orientation" | "cols" | "imageSize" | "spacing" | "margin" | "cover" | "title" | "subtitle" | "footer" | "p2Pct" | "p2Style" | "p2Label">;
};

export type SavedProductReport = { id: string; name: string; config: ProductReportConfig; builtin?: boolean; updatedAt?: number };

export const defaultReport = (): ProductReportConfig => ({
  mode: "all", categories: [], productIds: [], basis: "sale", stock: "all", prices: "sale",
  show: { image: true, name: true, sku: false, cat: false, unit: true, qty: false, desc: false, low: false }, p2: false, notes: {},
  groupByCategory: true,
  style: { format: "a4", orientation: "portrait", cols: 3, imageSize: "m", spacing: "normal", margin: "m", cover: false, title: "", subtitle: "", footer: "", p2Pct: 10, p2Style: "stacked", p2Label: "" },
});

/** Ready-made configurations (always offered; the user's own are saved next to them). */
export const PRESETS: { id: string; names: Record<"ar" | "fr" | "en", string>; patch: (c: ProductReportConfig) => ProductReportConfig }[] = [
  { id: "customer", names: { ar: "كتالوغ الأسعار للزبناء", fr: "Catalogue prix clients", en: "Customer price catalogue" }, patch: (c) => ({ ...c, prices: "sale", show: { ...c.show, qty: false, sku: false, cat: false }, style: { ...c.style, cover: true } }) },
  { id: "internal", names: { ar: "لائحة المنتجات الداخلية", fr: "Liste produits interne", en: "Internal product list" }, patch: (c) => ({ ...c, prices: "both", show: { ...c.show, qty: true, sku: true, cat: true, low: true }, style: { ...c.style, cover: false, cols: 4 } }) },
  { id: "stock", names: { ar: "لائحة المخزون", fr: "Liste de stock", en: "Stock list" }, patch: (c) => ({ ...c, prices: "none", show: { ...c.show, qty: true, sku: true, cat: false, low: true }, style: { ...c.style, cover: false, cols: 4 } }) },
  { id: "noprice", names: { ar: "كتالوغ بدون أسعار", fr: "Catalogue sans prix", en: "Catalogue without prices" }, patch: (c) => ({ ...c, prices: "none", show: { ...c.show, qty: false, sku: false }, style: { ...c.style, cover: true } }) },
  { id: "category", names: { ar: "كتالوغ فئات مختارة", fr: "Catalogue par catégories choisies", en: "Selected-category catalogue" }, patch: (c) => ({ ...c, mode: "categories", prices: "sale", style: { ...c.style, cover: true } }) },
];

export const presetConfig = (id: string): ProductReportConfig => (PRESETS.find((p) => p.id === id) || PRESETS[0]).patch(defaultReport());

type P = CatalogueSourceProduct & { minStock?: number };

const idOf = (p: P) => String(p.id);
export const costOf = (p: P) => p.lastPurchasePrice ?? p.firstPurchasePrice ?? 0;
export const priceBy = (p: P, basis: PriceBasis) => (basis === "purchase" ? costOf(p) : sellingPrice(p));

/** Products chosen by the selection mode, each exactly once (mixed selections never duplicate). */
export function selectProducts<T extends P>(products: T[], cfg: ProductReportConfig): T[] {
  const cats = new Set(cfg.categories.map((c) => c.trim()));
  const ids = new Set(cfg.productIds);
  const seen = new Set<string>();
  const out: T[] = [];
  for (const p of products) {
    const id = idOf(p);
    if (seen.has(id)) continue;
    const inCat = cats.has((p.category || "").trim());
    const inId = ids.has(id);
    const ok = cfg.mode === "all" || (cfg.mode === "categories" && inCat) || (cfg.mode === "products" && inId) || (cfg.mode === "mixed" && (inCat || inId));
    if (ok) { seen.add(id); out.push(p); }
  }
  return out;
}

export function applyFilters<T extends P>(list: T[], cfg: ProductReportConfig, lowLimit: (p: T) => number): T[] {
  return list.filter((p) => {
    const v = priceBy(p, cfg.basis);
    if (cfg.min !== undefined && !(v >= cfg.min)) return false;
    if (cfg.max !== undefined && !(v <= cfg.max)) return false;
    const st = p.stock ?? 0;
    if (cfg.stock === "out" && st > 0) return false;
    if (cfg.stock === "in" && !(st > 0)) return false;
    if (cfg.stock === "low" && !(st > 0 && st <= lowLimit(p))) return false;
    return true;
  });
}

/** Sections for the shared catalogue renderer (alphabetical inside a category, category order as in the Catalogue). */
export function buildReportSections<T extends P>(products: T[], cfg: ProductReportConfig, lowLimit: (p: T) => number, locale = "en"): CatalogueSection[] {
  const list = applyFilters(selectProducts(products, cfg), cfg, lowLimit);
  const item = (p: T) => { const id = idOf(p); return {
    id: p.id ?? "", name: p.name, image: p.image, unit: p.unit,
    price: cfg.prices === "sale" || cfg.prices === "both" ? sellingPrice(p) : 0,
    stock: typeof p.stock === "number" ? p.stock : undefined,
    cost: costOf(p) || undefined,
    sku: (p.barcode || "").trim() || undefined,
    category: (p.category || "").trim(),
    lowAt: lowLimit(p),
    note: cfg.show.desc ? (cfg.notes?.[id] || undefined) : undefined,
  }; };
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, locale);
  if (!cfg.groupByCategory) return list.length ? [{ key: "all", category: "", items: [...list].sort(byName).map(item) }] : [];
  const groups = new Map<string, T[]>();
  for (const p of list) { const k = (p.category || "").trim(); (groups.get(k) || groups.set(k, []).get(k)!).push(p); }
  return orderCategories([...groups.keys()], locale).map((k) => ({ key: k, category: k, items: groups.get(k)!.sort(byName).map(item) }));
}

/** CatalogueStyle for the renderer. "Both" prices = selling price + purchase price line; "purchase" shows only the purchase price as the main price. */
export function reportStyle(cfg: ProductReportConfig): CatalogueStyle {
  const sale = cfg.prices === "sale" || cfg.prices === "both";
  const cost = cfg.prices === "purchase" || cfg.prices === "both";
  return {
    ...cfg.style, theme: "orange",
    show: { image: cfg.show.image, name: cfg.show.name, price: sale, cost, unit: cfg.show.unit, qty: cfg.show.qty, sku: cfg.show.sku, cat: cfg.show.cat, desc: cfg.show.desc, id: false, low: cfg.show.low, price2: sale && cfg.p2 },
  };
}

export const saveReport = (list: SavedProductReport[], id: string | undefined, name: string, config: ProductReportConfig): { list: SavedProductReport[]; id: string } => {
  const now = Date.now();
  if (id && list.some((r) => r.id === id)) return { id, list: list.map((r) => (r.id === id ? { ...r, name, config: structuredClone(config), updatedAt: now } : r)) };
  const nid = now.toString(36) + Math.random().toString(36).slice(2, 6);
  return { id: nid, list: [...list, { id: nid, name: name.trim() || "Report", config: structuredClone(config), updatedAt: now }] };
};
export const deleteReport = (list: SavedProductReport[], id: string) => list.filter((r) => r.id !== id);
