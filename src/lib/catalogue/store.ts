/**
 * Independent saved catalogues. Pure functions over a plain array stored in the existing settings row
 * (`settings.catalogues`), so there is no new table and no schema change. The legacy single layout
 * (`settings.catalogueLayout`) is never modified or removed: it is only COPIED into the first catalogue.
 */
import type { CatalogueLayout } from "./model";

export type CatDocLang = "ar" | "fr" | "en";

export type SavedCatalogue = {
  id: string;
  name: string;
  description?: string;
  lang: CatDocLang;
  layout: CatalogueLayout;
  createdAt: number;
  updatedAt: number;
};

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** The catalogues to work with: the saved ones, or — when none exist yet — one built from the legacy layout. */
export function resolveCatalogues(saved: SavedCatalogue[] | undefined, legacy: CatalogueLayout | undefined, lang: CatDocLang, defaultName: string): SavedCatalogue[] {
  if (saved && saved.length) return saved;
  const now = Date.now();
  return [{ id: "default", name: defaultName, lang, layout: legacy || {}, createdAt: now, updatedAt: now }];
}

export const activeOf = (list: SavedCatalogue[], id: string | undefined) => list.find((c) => c.id === id) || list[0];

export function createCatalogue(list: SavedCatalogue[], name: string, lang: CatDocLang, description = ""): { list: SavedCatalogue[]; id: string } {
  const now = Date.now();
  const id = newId();
  return { id, list: [...list, { id, name: name.trim() || "Catalogue", description, lang, layout: {}, createdAt: now, updatedAt: now }] };
}

/** Deep copy (same products/sections/order/design) under a new name. */
export function duplicateCatalogue(list: SavedCatalogue[], id: string, name: string): { list: SavedCatalogue[]; id: string } {
  const src = list.find((c) => c.id === id);
  if (!src) return { list, id };
  const now = Date.now();
  const nid = newId();
  return { id: nid, list: [...list, { ...structuredClone(src), id: nid, name, createdAt: now, updatedAt: now }] };
}

export const updateCatalogue = (list: SavedCatalogue[], id: string, patch: Partial<Pick<SavedCatalogue, "name" | "description" | "lang" | "layout">>): SavedCatalogue[] =>
  list.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c));

/** At least one catalogue always remains. */
export const deleteCatalogue = (list: SavedCatalogue[], id: string): SavedCatalogue[] => (list.length <= 1 ? list : list.filter((c) => c.id !== id));
