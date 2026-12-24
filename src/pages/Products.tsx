import { useLiveQuery } from "dexie-react-hooks";
import { confirmAction } from "@/lib/platform";
import { useCategoryRows, useProducts, useSettings } from "@/lib/live-store";
import { memo, useEffect, useMemo, useState } from "react";
import { useOpenParam } from "@/hooks/use-open-param";
import { db, ensureSettings, lowStockLimit, type Category, type Product } from "@/lib/db";
import { fmtMoney, fmtQty } from "@/lib/format";
import { fileToProductImage } from "@/lib/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Package, ImagePlus, Edit, Trash2, Tags } from "lucide-react";
import { toast } from "sonner";
import SearchableSelect from "@/components/SearchableSelect";
import CatalogImage from "@/components/CatalogImage";
import { logActivity } from "@/lib/activity";
import { canDeleteProduct } from "@/lib/integrity";
import ProductDialog from "@/components/ProductDialog";
import { useT } from "@/hooks/use-t";
import SearchBar from "@/components/SearchBar";
import TileSizeButton, { catalogGrid, useTileSize } from "@/components/TileSizeButton";
import PageHeader from "@/components/ui/page-header";
import PageReportButton from "@/components/PageReportButton";
import FilterChip from "@/components/ui/filter-chip";
import Segmented from "@/components/ui/segmented";
import EmptyState from "@/components/ui/empty-state";
import dict from "@/locales/products";
import filtersDict from "@/locales/filters";
import FilterSheet, { FilterGroup } from "@/components/ui/filter-sheet";
import SortSelect from "@/components/ui/sort-select";
import { usePagination, useDebouncedValue } from "@/lib/performance";

type Tab = "products" | "categories";
type StockFilter = "all" | "available" | "low" | "out";
type ProductSort = "nameAsc" | "nameDesc" | "priceHigh" | "priceLow" | "stockHigh" | "stockLow";
type CategoryFilter = "all" | "with" | "empty";
type CategorySort = "name" | "most" | "fewest";

/** Memoized product tile - only re-renders when its own props change. */
const ProductCardTile = memo(function ProductCardTile({
  product,
  limit,
}: {
  product: Product;
  limit: number;
}) {
  const { t } = useT(dict);
  const [open, setOpen] = useState(false);
  const low = product.stock <= limit;
  const out = product.stock <= 0;
  const sell = (product.lastPurchasePrice || 0) + (product.marginNormal || 0);

  const remove = async () => {
    if (!(await confirmAction(t("confirmDeleteProduct", { name: product.name })))) return;
    const check = await canDeleteProduct(product.id!);
    if (!check.ok) {
      toast.error(check.reason!);
      return;
    }
    await db.products.delete(product.id!);
    await logActivity("product_delete", product.name);
    toast.success(t("deleted"));
    setOpen(false);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={product.name}
        className="group relative text-start surface p-2 transition-colors hover:border-primary/40"
      >
        <div className="relative rounded-xl overflow-hidden mb-1.5 bg-secondary/40">
          <CatalogImage src={product.image} alt={product.name} />
          <span className="absolute top-1 start-1 text-[10px] font-medium px-1.5 py-0.5 rounded border border-border bg-card/95 text-foreground">
            {fmtQty(product.stock)}
          </span>
          {low && (
            <span className="absolute bottom-1 end-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-warning text-warning-foreground">
              {t("low")}
            </span>
          )}
        </div>
        <p className="font-medium text-[13px] truncate leading-tight">{product.name}</p>
        <p className="num font-semibold text-sm mt-1 truncate">{fmtMoney(sell)}</p>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="truncate">{product.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="flex gap-3">
              <div className="w-24 shrink-0">
                <CatalogImage src={product.image} alt={product.name} rounded="rounded-xl" iconSize="w-8 h-8" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-muted-foreground text-xs truncate">{product.category || t("noCategory")}</p>
                <p className="break-words">
                  {t("stockLabel")} <strong className={out ? "text-destructive" : low ? "text-warning" : "text-success"}>
                    {fmtQty(product.stock)} {product.unit || t("unitDefault")}
                  </strong>
                </p>
                <p className="text-xs text-muted-foreground break-words">{t("alertLimit")} {limit} {product.unit || t("unitDefault")}</p>
                <p className="text-xs text-muted-foreground break-words">{t("lastPurchase")} {fmtMoney(product.lastPurchasePrice || 0)}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <PriceTag label={t("priceNormal")} value={product.marginNormal} />
              <PriceTag label={t("priceWholesale")} value={product.marginWholesale} />
              <PriceTag label={t("priceSpecial")} value={product.marginSpecial} />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <CatalogProductDialog product={product}>
              <Button variant="hero" className="flex-1">
                <Edit className="w-4 h-4" /> {t("edit")}
              </Button>
            </CatalogProductDialog>
            <Button variant="secondary" onClick={remove}>
              <Trash2 className="w-4 h-4 text-destructive" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}, (prev, next) =>
  prev.product.id === next.product.id &&
  prev.product.stock === next.product.stock &&
  prev.product.name === next.product.name &&
  prev.product.image === next.product.image &&
  prev.product.lastPurchasePrice === next.product.lastPurchasePrice &&
  prev.product.marginNormal === next.product.marginNormal &&
  prev.product.marginWholesale === next.product.marginWholesale &&
  prev.product.marginSpecial === next.product.marginSpecial &&
  prev.product.category === next.product.category &&
  prev.product.unit === next.product.unit &&
  prev.limit === next.limit);

/** Memoized category tile. */
const CategoryCardTile = memo(function CategoryCardTile({
  category,
  count,
  onOpen,
}: {
  category: Category;
  count: number;
  onOpen: () => void;
}) {
  const { t } = useT(dict);
  const remove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirmAction(t("confirmDeleteCategory", { name: category.name })))) return;
    await db.categories.delete(category.id!);
    toast.success(t("categoryDeleted"));
  };

  return (
    <div className="pos-catalog-item group relative surface p-2 transition-colors hover:border-primary/40">
      <button onClick={onOpen} className="w-full text-start">
        <div className="relative rounded-xl overflow-hidden mb-1.5 bg-secondary/40">
          <CatalogImage src={category.image} alt={category.name} />
          <span className="absolute top-1 start-1 text-[10px] font-medium px-1.5 py-0.5 rounded border border-border bg-card/95">
            {count}
          </span>
        </div>
        <p className="font-medium text-xs truncate leading-tight">{category.name}</p>
        <p className="text-[10px] text-muted-foreground truncate mt-0.5">{count} {t("productCount")}</p>
      </button>
      <div className="flex gap-1 mt-1.5">
        <CatalogCategoryDialog category={category}>
          <Button variant="secondary" size="sm" className="flex-1 h-7">
            <Edit className="w-3 h-3" />
          </Button>
        </CatalogCategoryDialog>
        <Button variant="ghost" size="sm" className="h-7" onClick={remove}>
          <Trash2 className="w-3 h-3 text-destructive" />
        </Button>
      </div>
    </div>
  );
}, (prev, next) =>
  prev.category.id === next.category.id &&
  prev.category.name === next.category.name &&
  prev.category.image === next.category.image &&
  prev.count === next.count);

function PriceTag({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-secondary rounded-md p-2 text-center min-w-0">
      <p className="text-muted-foreground truncate">{label}</p>
      <p className="font-medium">+{value}</p>
    </div>
  );
}

export default function Products({
  initialTab = "products",
  embedded = false,
}: {
  initialTab?: Tab;
  embedded?: boolean;
} = {}) {
  const { t } = useT(dict);
  const catalogSize = useTileSize("catalogTile");
  const { t: tf } = useT(filtersDict);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 100);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [sort, setSort] = useState<ProductSort>("nameAsc");
  const [catFilter, setCatFilter] = useState<CategoryFilter>("all");
  const [catSort, setCatSort] = useState<CategorySort>("name");

  const allProducts = useProducts();
  const categories = useLiveQuery(() => db.categories.orderBy("name").toArray(), []) || [];
  const settings = useSettings();

  // Deep link: ?open=<product id> opens that product's editor directly.
  const { target: openTarget, done: openDone } = useOpenParam();
  const [focusProduct, setFocusProduct] = useState<Product | null>(null);
  useEffect(() => {
    if (!openTarget || !allProducts) return;
    const p = allProducts.find((x) => x.id === Number(openTarget));
    if (p) setFocusProduct(p);
    openDone();
  }, [openTarget, allProducts]);

  const products = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    const sellPrice = (p: Product) => (p.lastPurchasePrice || 0) + (p.marginNormal || 0);
    const limit = settings?.lowStockThreshold ?? 5;
    const rows = allProducts.filter((p) => {
      if (term && !(p.name.toLowerCase().includes(term) || (p.barcode || "").includes(term) || (p.category || "").toLowerCase().includes(term)))
        return false;
      if (categoryFilter && (p.category || "").trim() !== categoryFilter) return false;
      const pLimit = lowStockLimit(p, settings);
      if (stockFilter === "available" && p.stock <= 0) return false;
      if (stockFilter === "low" && !(p.stock > 0 && p.stock <= pLimit)) return false;
      if (stockFilter === "out" && p.stock > 0) return false;
      return true;
    });
    switch (sort) {
      case "nameDesc": return rows.sort((a, b) => b.name.localeCompare(a.name));
      case "priceHigh": return rows.sort((a, b) => sellPrice(b) - sellPrice(a));
      case "priceLow": return rows.sort((a, b) => sellPrice(a) - sellPrice(b));
      case "stockHigh": return rows.sort((a, b) => b.stock - a.stock);
      case "stockLow": return rows.sort((a, b) => a.stock - b.stock);
      default: return rows.sort((a, b) => a.name.localeCompare(b.name));
    }
  }, [allProducts, debouncedQ, categoryFilter, stockFilter, sort, settings]);

  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev, goTo } = usePagination(products, 50);

  const categoryCards = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    let rows = categories.map((c) => ({
      category: c,
      count: allProducts.filter((p) => (p.category || "").trim() === c.name).length,
    }));
    if (term) rows = rows.filter((r) => r.category.name.toLowerCase().includes(term));
    if (catFilter === "with") rows = rows.filter((r) => r.count > 0);
    if (catFilter === "empty") rows = rows.filter((r) => r.count === 0);
    if (catSort === "most") return rows.sort((a, b) => b.count - a.count);
    if (catSort === "fewest") return rows.sort((a, b) => a.count - b.count);
    return rows.sort((a, b) => a.category.name.localeCompare(b.category.name));
  }, [categories, allProducts, debouncedQ, catFilter, catSort]);

  return (
    <div className={embedded ? "space-y-4" : "space-y-6"}>
      {!embedded && (
        <PageHeader
          title={t("title")}
          subtitle={t("countSummary", { products: allProducts.length, categories: categories.length })}
          action={
            <div className="flex flex-wrap gap-2">
            <PageReportButton kind="performance" kinds={["performance", "stockperf", "movements", "returns", "sales"]} />
            {tab === "categories" ? (
              <CatalogCategoryDialog>
                <Button variant="hero" size="lg">
                  <Plus className="w-4 h-4" /> {t("newCategory")}
                </Button>
              </CatalogCategoryDialog>
            ) : (
              <CatalogProductDialog>
                <Button variant="hero" size="lg">
                  <Plus className="w-4 h-4" /> {t("newProduct")}
                </Button>
              </CatalogProductDialog>
            )}
            </div>
          }
        />
      )}

      {!embedded && (
        <Segmented
          value={tab}
          onChange={(v) => setTab(v)}
          options={[
            { value: "products", label: t("tabProducts"), icon: Package, count: allProducts.length },
            { value: "categories", label: t("tabCategories"), icon: Tags, count: categories.length },
          ]}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SearchBar
          value={q}
          onChange={setQ}
          placeholder={tab === "products" ? t("searchProducts") : t("searchCategories")}
          className="flex-1 min-w-[220px]"
        />
        <TileSizeButton field="catalogTile" />
        {tab === "products" ? (
          <>
            <FilterSheet
              activeCount={(stockFilter !== "all" ? 1 : 0) + (sort !== "nameAsc" ? 1 : 0)}
              onClear={() => { setStockFilter("all"); setSort("nameAsc"); }}
              className="h-11 shrink-0"
            >
              <FilterGroup label={tf("sortBy")}>
                <SortSelect value={sort} onChange={(v) => setSort(v as ProductSort)} options={[
                  { value: "nameAsc", label: tf("nameAsc") },
                  { value: "nameDesc", label: tf("nameDesc") },
                  { value: "priceHigh", label: tf("amountHigh") },
                  { value: "priceLow", label: tf("amountLow") },
                  { value: "stockHigh", label: tf("stockHigh") },
                  { value: "stockLow", label: tf("stockLow") },
                ]} />
              </FilterGroup>
              <FilterGroup label={t("stockAvailability")}>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { v: "all", label: tf("allOption") },
                    { v: "available", label: tf("available") },
                    { v: "low", label: tf("lowStockOnly") },
                    { v: "out", label: tf("outOfStock") },
                  ] as const).map((option) => (
                    <button
                      key={option.v}
                      type="button"
                      onClick={() => setStockFilter(option.v)}
                      className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                        stockFilter === option.v
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:border-primary/40"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </FilterGroup>
            </FilterSheet>
          </>
        ) : (
          <>
            <FilterSheet
              activeCount={(catFilter !== "all" ? 1 : 0) + (catSort !== "name" ? 1 : 0)}
              onClear={() => { setCatFilter("all"); setCatSort("name"); }}
              className="h-11 shrink-0"
            >
              <FilterGroup label={tf("sortBy")}>
                <SortSelect value={catSort} onChange={(v) => setCatSort(v as CategorySort)} options={[
                  { value: "name", label: tf("nameAsc") },
                  { value: "most", label: tf("mostProducts") },
                  { value: "fewest", label: tf("fewestProducts") },
                ]} />
              </FilterGroup>
              <FilterGroup label={tf("categoryLabel")}>
                <div className="grid grid-cols-1 gap-1.5">
                  {([
                    { v: "all", label: tf("allOption") },
                    { v: "with", label: tf("withProducts") },
                    { v: "empty", label: tf("emptyCategories") },
                  ] as const).map((option) => (
                    <button
                      key={option.v}
                      type="button"
                      onClick={() => setCatFilter(option.v)}
                      className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                        catFilter === option.v
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:border-primary/40"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </FilterGroup>
            </FilterSheet>
          </>
        )}
      </div>

      {tab === "products" && (
        <div className="flex gap-1.5 flex-wrap">
          <FilterChip active={!categoryFilter} onClick={() => setCategoryFilter("")}>
            {t("all")} ({allProducts.length})
          </FilterChip>
          {categories.map((c) => (
            <FilterChip
              key={c.id}
              active={categoryFilter === c.name}
              onClick={() => setCategoryFilter(categoryFilter === c.name ? "" : c.name)}
            >
              {c.name}
            </FilterChip>
          ))}
        </div>
      )}

      {focusProduct && (
        <ProductDialog open onOpenChange={(o: boolean) => !o && setFocusProduct(null)} product={focusProduct} />
      )}

      {tab === "products" ? (
        pageItems.length === 0 ? (
          <EmptyState icon={Package} text={t("noProductsMatch")} />
        ) : (
          <>
            <div className={`grid ${catalogGrid(catalogSize)} gap-3 items-start`}>
              {pageItems.map((p) => (
                <ProductCardTile key={p.id} product={p} limit={lowStockLimit(p, settings)} />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="flex justify-center gap-2 mt-4">
                <Button variant="secondary" size="sm" onClick={prev} disabled={!hasPrev}>
                  ←
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {page + 1} of {totalPages}
                </span>
                <Button variant="secondary" size="sm" onClick={next} disabled={!hasNext}>
                  →
                </Button>
              </div>
            )}
          </>
        )
      ) : categoryCards.length === 0 ? (
        <EmptyState icon={Tags} text={t("noCategoriesYet")} />
      ) : (
        <div className={`grid ${catalogGrid(catalogSize)} gap-3 items-start`}>
          {categoryCards.map(({ category, count }) => (
            <CategoryCardTile
              key={category.id}
              category={category}
              count={count}
              onOpen={() => {
                setTab("products");
                setCategoryFilter(category.name);
                setQ("");
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}


/* ---------------- product dialog ---------------- */
export function CatalogProductDialog({ children, product }: { children: React.ReactNode; product?: Product }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="contents" onClick={() => setOpen(true)}>
        {children}
      </span>
      {open && <ProductDialog open={open} onOpenChange={setOpen} product={product} />}
    </>
  );
}

/* ---------------- category dialog ---------------- */
export function CatalogCategoryDialog({ children, category }: { children: React.ReactNode; category?: Category }) {
  const { t } = useT(dict);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(category?.name || "");
  const [image, setImage] = useState(category?.image || "");
  const categories = useCategoryRows();
  const products = useProducts();

  const onImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImage(await fileToProductImage(f));
  };

  const save = async () => {
    const clean = name.trim();
    if (!clean) {
      toast.error(t("enterCategoryName"));
      return;
    }
    if (categories.some((c) => c.name === clean && c.id !== category?.id)) {
      toast.error(t("categoryExists"));
      return;
    }
    if (category?.id) {
      const oldName = category.name;
      await db.transaction("rw", db.categories, db.products, async () => {
        await db.categories.update(category.id!, { name: clean, image });
        if (oldName !== clean) {
          const matches = products.filter((p) => (p.category || "").trim() === oldName);
          await Promise.all(matches.map((p) => db.products.update(p.id!, { category: clean })));
        }
      });
      toast.success(t("categoryUpdated"));
    } else {
      await db.categories.add({ name: clean, image, createdAt: Date.now() });
      toast.success(t("categoryAdded"));
      setName("");
      setImage("");
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{category ? t("editCategory") : t("newCategoryTitle")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block cursor-pointer">
            {image ? (
              <div className="w-full max-w-[240px] mx-auto">
                <CatalogImage src={image} alt="category preview" rounded="rounded-xl" iconSize="w-8 h-8" />
              </div>
            ) : (
              <div className="w-full aspect-[4/3] rounded-xl border-2 border-dashed border-border flex items-center justify-center hover:border-primary transition">
                <ImagePlus className="w-8 h-8 text-muted-foreground" />
              </div>
            )}
            <input type="file" accept="image/*" className="hidden" onChange={onImage} />
          </label>
          <div>
            <Label>{t("categoryNameLabel")}</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("categoryNamePh")} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="hero" className="w-full" onClick={save}>
            {category ? t("update") : t("add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
