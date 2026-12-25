import { useEffect, useMemo, useRef, useState } from "react";
import { useCategoryRows, useProducts, useSettings } from "@/lib/live-store";
import { useLiveQuery } from "dexie-react-hooks";
import { db, ensureSettings, type Product } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ImagePlus, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import SearchableSelect from "@/components/SearchableSelect";
import CatalogImage from "@/components/CatalogImage";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/products";
import { studioProcess, warmupCutout, type StudioResult } from "@/lib/product-image";
import { logActivity } from "@/lib/activity";

/**
 * The full product form (same fields as the Products page) used both there and
 * inline from Sales / Purchases. Saving persists the product and returns it.
 */
const SM = {
  ar: { units: ["حبة", "كغ", "غ", "لتر", "علبة", "كرتونة", "قطعة", "حزمة"], similar: "منتجات مشابهة", use: "استعمال فئة ووحدة وأرباح", exists: "منتج بنفس الاسم موجود" },
  fr: { units: ["unité", "kg", "g", "litre", "boîte", "carton", "pièce", "paquet"], similar: "Produits similaires", use: "Utiliser catégorie, unité et marges", exists: "Un produit du même nom existe" },
  en: { units: ["unit", "kg", "g", "liter", "box", "carton", "piece", "pack"], similar: "Similar products", use: "Use category, unit and margins", exists: "A product with this name exists" },
};
const norm = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

export default function ProductDialog({
  open,
  onOpenChange,
  product,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: Product | null;
  onSaved?: (saved: Product) => void;
}) {
  const { t, lang } = useT(dict);
  const sm = SM[lang as keyof typeof SM] || SM.en;
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [category, setCategory] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [barcode, setBarcode] = useState("");
  const [image, setImage] = useState("");
  const [studio, setStudio] = useState<StudioResult | null>(null);
  const [studioMode, setStudioMode] = useState<"smart" | "fit">("smart");
  const [busy, setBusy] = useState(false);
  const pendingImg = useRef<Promise<string | null> | null>(null);
  const [minStock, setMinStock] = useState("");
  const [marginNormal, setMarginNormal] = useState("5");
  const [marginWholesale, setMarginWholesale] = useState("3");
  const [marginSpecial, setMarginSpecial] = useState("1");
  const settings = useSettings();
  const allProducts = useProducts();
  const savedCategories = useCategoryRows();

  useEffect(() => {
    if (!open) return;
    const warm = setTimeout(warmupCutout, 1500); // let the dialog settle first
    setName(product?.name || "");
    setUnit(product?.unit || t("unitDefault"));
    setCategory(product?.category || "");
    setNewCategory("");
    setBarcode(product?.barcode || "");
    setImage(product?.image || "");
    setStudio(null);
    setMinStock(product?.minStock !== undefined ? String(product.minStock) : "");
    setMarginNormal(String(product?.marginNormal ?? 5));
    setMarginWholesale(String(product?.marginWholesale ?? 3));
    setMarginSpecial(String(product?.marginSpecial ?? 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => clearTimeout(warm);
  }, [open, product?.id]);

  const categories = useMemo(
    () => !open ? [] as string[] : Array.from(
      new Set([
        ...savedCategories.map((c) => c.name.trim()).filter(Boolean),
        ...allProducts.map((p) => (p.category || "").trim()).filter(Boolean),
      ]),
    ).sort(),
    [open, savedCategories, allProducts],
  );

  const onImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    e.target.value = "";
    setBusy(true);
    const job = (async () => {
      try {
        const r = await studioProcess(f);
        setStudio(r);
        setStudioMode(r.recommended);
        setImage(r[r.recommended]);
        return r[r.recommended] as string;
      } catch {
        toast.error("Image error");
        return null;
      } finally {
        setBusy(false);
      }
    })();
    pendingImg.current = job;
    await job;
  };
  const pickMode = (m: "smart" | "fit") => {
    if (!studio) return;
    setStudioMode(m);
    setImage(studio[m]);
  };

  const similar = useMemo(() => {
    const q = norm(name);
    if (q.length < 2) return [] as Product[];
    const words = q.split(" ").filter((w) => w.length > 1);
    const scored: Array<[number, Product]> = [];
    for (const p of allProducts) {
      if (p.id === product?.id) continue;
      const n = norm(p.name);
      let sc = 0;
      if (n === q) sc = 100;
      else if (n.includes(q) || q.includes(n)) sc = 60;
      else sc = words.filter((w) => n.includes(w)).length * 10;
      if (sc >= 10) scored.push([sc, p]);
    }
    return scored.sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]);
  }, [name, allProducts, product?.id]);
  const exact = similar.find((p) => norm(p.name) === norm(name));
  const applyFrom = (p: Product) => {
    if (p.category) { setCategory(p.category); setNewCategory(""); }
    if (p.unit) setUnit(p.unit);
    setMarginNormal(String(p.marginNormal ?? 0));
    setMarginWholesale(String(p.marginWholesale ?? 0));
    setMarginSpecial(String(p.marginSpecial ?? 0));
  };

  const submit = async () => {
    // never save while the photo is still being processed (would drop it)
    let finalImage = image;
    if (pendingImg.current) { const r = await pendingImg.current; pendingImg.current = null; if (r) finalImage = r; }
    const clean = name.trim();
    if (!clean) {
      toast.error(t("enterProductName"));
      return;
    }
    const duplicate = allProducts.find(
      (p) =>
        p.id !== product?.id &&
        (p.name.trim().toLowerCase() === clean.toLowerCase() ||
          (barcode.trim() && (p.barcode || "").trim() === barcode.trim())),
    );
    if (duplicate) {
      toast.error(t("duplicateProduct", { name: duplicate.name }));
      return;
    }
    const parsedMin = minStock.trim() === "" ? undefined : Math.max(0, parseFloat(minStock) || 0);
    const data = {
      name: clean,
      unit,
      category: category.trim(),
      barcode: barcode.trim(),
      image: finalImage,
      minStock: parsedMin,
      marginNormal: parseFloat(marginNormal) || 0,
      marginWholesale: parseFloat(marginWholesale) || 0,
      marginSpecial: parseFloat(marginSpecial) || 0,
    };
    if (data.category && !savedCategories.some((c) => c.name === data.category)) {
      await db.categories.add({ name: data.category, image: finalImage || undefined, createdAt: Date.now() });
    }
    let saved: Product;
    if (product?.id) {
      await db.products.update(product.id, data);
      saved = (await db.products.get(product.id))!;
      await logActivity("product_edit", data.name, { type: "product", id: saved.id! });
      toast.success(t("updated"));
    } else {
      const id = await db.products.add({ ...data, stock: 0, createdAt: Date.now() });
      saved = (await db.products.get(id))!;
      await logActivity("product_add", data.name, { type: "product", id });
      toast.success(t("added"));
    }
    onOpenChange(false);
    onSaved?.(saved);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>{product ? t("editProduct") : t("newProduct")}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 gap-4 overflow-y-auto sm:grid-cols-2 [&>div:first-child]:sm:col-span-2 [&>div:nth-child(4)]:sm:col-span-2 [&>.space-y-2]:sm:col-span-2 [&>p]:sm:col-span-2">
          <div className="flex items-center gap-3">
            <label className="cursor-pointer shrink-0">
              {busy ? (
                <div className="w-20 h-20 rounded-xl border border-border flex items-center justify-center shrink-0">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : image ? (
                <div className="w-20 shrink-0">
                  <CatalogImage src={image} alt="preview" rounded="rounded-xl" iconSize="w-6 h-6" />
                </div>
              ) : (
                <div className="w-20 h-20 rounded-xl border-2 border-dashed border-border flex items-center justify-center hover:border-primary transition shrink-0">
                  <ImagePlus className="w-6 h-6 text-muted-foreground" />
                </div>
              )}
              <input type="file" accept="image/*" className="hidden" onChange={onImage} />
            </label>
            <div className="flex-1 min-w-0">
              <Label>{t("productName")}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("productNamePh")} autoFocus />
              {name.trim().length > 1 && similar.length > 0 && (
                <div className={`mt-2 rounded-md border px-2 py-1.5 text-xs ${exact ? "border-destructive/50 bg-destructive/5" : "border-input bg-secondary/40"}`}>
                  <p className="font-semibold mb-1">{exact ? sm.exists : sm.similar}</p>
                  {similar.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 py-0.5">
                      <span className="truncate">{p.name}{p.category ? ` · ${p.category}` : ""}</span>
                      {!product && (
                        <button type="button" onClick={() => applyFrom(p)} className="shrink-0 text-primary underline">{sm.use}</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {studio && studio.smart !== studio.fit && (
                <div className="mt-2 flex gap-1 text-xs">
                  <button type="button" onClick={() => pickMode("smart")} className={`flex items-center gap-1 rounded-md border px-2 py-1 ${studioMode === "smart" ? "border-primary bg-primary/10 text-primary" : "border-input"}`}>
                    <Sparkles className="h-3 w-3" /> Smart
                  </button>
                  <button type="button" onClick={() => pickMode("fit")} className={`rounded-md border px-2 py-1 ${studioMode === "fit" ? "border-primary bg-primary/10 text-primary" : "border-input"}`}>
                    Original
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <Label>{t("unit")}</Label>
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={t("unitPh")} />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {sm.units.map((u) => (
                  <button key={u} type="button" onClick={() => setUnit(u)} className={`rounded-full border px-2 py-0.5 text-[11px] ${unit === u ? "border-primary bg-primary/10 text-primary" : "border-input"}`}>{u}</button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <Label>{t("category")}</Label>
              <SearchableSelect
                value={category}
                onChange={(v) => {
                  setCategory(v);
                  setNewCategory("");
                }}
                options={categories.map((c) => ({ value: c, label: c }))}
                placeholder={t("chooseCategory")}
                searchPlaceholder={t("searchCategoryPh")}
                emptyLabel={t("noCategoriesEmpty")}
              />
            </div>
          </div>
          <div>
            <Label>{t("orNewCategory")}</Label>
            <div className="flex gap-2">
              <Input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder={t("newCategoryPh")}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const v = newCategory.trim();
                  if (!v) return;
                  setCategory(v);
                  setNewCategory("");
                  toast.success(t("categorySelected", { name: v }));
                }}
              >
                {t("use")}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <Label>{t("barcode")}</Label>
              <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder={t("barcodePh")} dir="ltr" />
            </div>
            <div className="min-w-0">
              <Label>{t("minStockAlert")}</Label>
              <Input
                type="number"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                placeholder={t("defaultThreshold", { n: settings?.lowStockThreshold ?? 5 })}
              />
              <p className="text-[11px] text-muted-foreground mt-1 break-words">
                {t("unitHint", { unit: unit || t("unitDefault") })}
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t("margins")}</Label>
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground mb-1 truncate">{t("priceNormal")}</p>
                <Input type="number" value={marginNormal} onChange={(e) => setMarginNormal(e.target.value)} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground mb-1 truncate">{t("priceWholesale")}</p>
                <Input type="number" value={marginWholesale} onChange={(e) => setMarginWholesale(e.target.value)} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground mb-1 truncate">{t("priceSpecial")}</p>
                <Input type="number" value={marginSpecial} onChange={(e) => setMarginSpecial(e.target.value)} />
              </div>
            </div>
          </div>
          {!product && (
            <p className="text-xs text-muted-foreground break-words">{t("newProductHint")}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="hero" onClick={submit} className="w-full">{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
