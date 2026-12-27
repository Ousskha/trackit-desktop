/**
 * Independent catalogue pages. Pure functions over the catalogue layout — pages belong to the catalogue,
 * never to the product database. Nothing here deletes or edits a product; deleting a page only re-assigns
 * its products to a neighbouring page.
 *
 * Model: `layout.pages` (ordered {id,name}) + `layout.pageOf` (productId -> page id). Absent `pages` = automatic
 * pagination (with optional section page breaks). Products whose page is missing flow into trailing automatic pages.
 */
import { paginate, type CatalogueLayout, type CataloguePage, type CatalogueSection, type Geo } from "./model";

export const hasManualPages = (l: CatalogueLayout) => !!l.pages;
const newPageId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/** Turn the current automatic pagination into manual pages (one per printed page), preserving the exact arrangement. */
export function enableManualPages(layout: CatalogueLayout, auto: CataloguePage[], nameOf: (n: number) => string): CatalogueLayout {
  const pages: { id: string; name: string }[] = [];
  const pageOf: Record<string, string> = {};
  auto.forEach((p, i) => {
    const id = newPageId();
    pages.push({ id, name: nameOf(i + 1) });
    for (const b of p.blocks) if (b.kind === "row") for (const it of b.items) pageOf[String(it.id)] = id;
  });
  return { ...layout, pages, pageOf };
}

/** Back to automatic pagination (products, order and sections are untouched). */
export function disableManualPages(layout: CatalogueLayout): CatalogueLayout {
  const { pages: _p, pageOf: _o, ...rest } = layout;
  return rest;
}

export function addPage(layout: CatalogueLayout, name: string, atIndex?: number): { layout: CatalogueLayout; id: string } {
  const id = newPageId();
  const pages = [...(layout.pages || [])];
  pages.splice(atIndex ?? pages.length, 0, { id, name: name.trim() || "Page" });
  return { layout: { ...layout, pages }, id };
}

export const renamePage = (layout: CatalogueLayout, id: string, name: string): CatalogueLayout =>
  ({ ...layout, pages: (layout.pages || []).map((p) => (p.id === id ? { ...p, name } : p)) });

export function movePage(layout: CatalogueLayout, id: string, delta: number): CatalogueLayout {
  const pages = [...(layout.pages || [])];
  const i = pages.findIndex((p) => p.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= pages.length) return layout;
  [pages[i], pages[j]] = [pages[j], pages[i]];
  return { ...layout, pages };
}

/** Delete a page safely: its products move to the previous page (or the next one when it is the first). The last page cannot be deleted. */
export function deletePage(layout: CatalogueLayout, id: string): CatalogueLayout {
  const pages = layout.pages || [];
  const i = pages.findIndex((p) => p.id === id);
  if (i < 0 || pages.length <= 1) return layout;
  const heir = (pages[i - 1] || pages[i + 1]).id;
  const pageOf = Object.fromEntries(Object.entries(layout.pageOf || {}).map(([k, v]) => [k, v === id ? heir : v]));
  return { ...layout, pages: pages.filter((p) => p.id !== id), pageOf };
}

export const moveProductToPage = (layout: CatalogueLayout, productId: number | string, pageId: string): CatalogueLayout =>
  ({ ...layout, pageOf: { ...(layout.pageOf || {}), [String(productId)]: pageId } });

/** Move every visible product of a section to a page. */
export function moveSectionToPage(layout: CatalogueLayout, sectionItems: { id: number | string }[], pageId: string): CatalogueLayout {
  const pageOf = { ...(layout.pageOf || {}) };
  for (const it of sectionItems) pageOf[String(it.id)] = pageId;
  return { ...layout, pageOf };
}

export const pageOfProduct = (layout: CatalogueLayout, id: number | string) => {
  const pg = layout.pageOf?.[String(id)];
  return pg && (layout.pages || []).some((p) => p.id === pg) ? pg : undefined;
};

/** Products per page id ("" = not assigned to any existing page). */
export function pageCounts(layout: CatalogueLayout, sections: { items: { id: number | string }[] }[]): Record<string, number> {
  const out: Record<string, number> = { "": 0 };
  for (const p of layout.pages || []) out[p.id] = 0;
  for (const s of sections) for (const it of s.items) { const pg = pageOfProduct(layout, it.id) ?? ""; out[pg] = (out[pg] || 0) + 1; }
  return out;
}

const restrict = (sections: CatalogueSection[], keep: (id: number | string) => boolean): CatalogueSection[] =>
  sections.map((s) => ({ ...s, items: s.items.filter((i) => keep(i.id)) })).filter((s) => s.items.length);

/** The printed pages: manual pages in the user's order (empty pages are not printed), then any unassigned products. */
export function buildPages(sections: CatalogueSection[], geo: Geo, layout: CatalogueLayout): CataloguePage[] {
  if (!layout.pages) return paginate(sections, geo, layout.breakBefore);
  const out: CataloguePage[] = [];
  for (const mp of layout.pages) {
    const secs = restrict(sections, (id) => pageOfProduct(layout, id) === mp.id);
    // a manual page is a deliberate unit: it starts on a new sheet and never mixes with the next page
    paginate(secs, geo, []).forEach((pg, n) => out.push({ ...pg, id: mp.id, name: mp.name, cont: n > 0 }));
  }
  const rest = restrict(sections, (id) => !pageOfProduct(layout, id));
  paginate(rest, geo, layout.breakBefore).forEach((pg) => out.push({ ...pg, id: "", name: "" }));
  return out;
}
