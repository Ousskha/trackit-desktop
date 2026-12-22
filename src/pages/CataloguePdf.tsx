import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Download, Printer, Share2, Loader2, Check, ListOrdered } from "lucide-react";
import CatalogueManager from "@/components/CatalogueManager";
import { db } from "@/lib/db";
import { toast } from "sonner";
import PageHeader from "@/components/ui/page-header";
import Segmented from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { useProducts, useSettings } from "@/lib/live-store";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/catalogue-pdf";
import { buildSectionsWithLayout, orderCategories, paginate, PAGE, type CatalogueLayout } from "@/lib/catalogue/model";
import { renderPages, wrapDoc, CATALOGUE_CSS, catLabel, type CatLang, type CatalogueMeta } from "@/lib/catalogue/render";
import { canShareFiles } from "@/lib/platform";
import { cn } from "@/lib/utils";

const PX_W = (PAGE.w * 96) / 25.4;
const PX_H = (PAGE.h * 96) / 25.4;

/** "د.م." / "DH": an Arabic symbol never appears on a French/English catalogue. */
function currencyFor(raw: string | undefined, lang: CatLang) {
  const c = (raw || "").trim();
  if (lang === "ar") return c || "د.م.";
  return !c || /[\u0600-\u06FF]/.test(c) ? "DH" : c;
}

/** Scaled, real page layout: the same HTML/CSS the PDF and the printer use. */
function PagePreview({ pages, lang }: { pages: string[]; lang: CatLang }) {
  const host = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const cols = w >= 900 ? 3 : w >= 560 ? 2 : 1;
  const gap = 20;
  const scale = w ? Math.min(1, (w - gap * (cols - 1)) / cols / PX_W) : 0.4;
  return (
    <div ref={host} className="w-full">
      <style>{CATALOGUE_CSS}</style>
      <div className="flex flex-wrap justify-center" style={{ gap }} data-testid="cat-preview">
        {pages.map((html, i) => (
          <div key={i} className="shadow-md border border-border bg-white" data-page={i + 1}
            style={{ width: PX_W * scale, height: PX_H * scale, overflow: "hidden" }}>
            <div style={{ width: PX_W, height: PX_H, transform: `scale(${scale})`, transformOrigin: "top left" }}
              dangerouslySetInnerHTML={{ __html: wrapDoc(html, lang) }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CataloguePdf() {
  const { t, lang: uiLang } = useT(dict);
  const products = useProducts();
  const settings = useSettings();
  const [mode, setMode] = useState<"all" | "pick">("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [docLang, setDocLang] = useState<CatLang>(uiLang);
  const [includeUnpriced, setIncludeUnpriced] = useState(false);
  const [busy, setBusy] = useState<null | "pdf" | "print" | "share">(null);
  const [manage, setManage] = useState(false);
  // Manual arrangement: kept in the existing settings row (no new table / schema change).
  const savedLayout = settings?.catalogueLayout;
  const [layout, setLayoutState] = useState<CatalogueLayout>({});
  const loaded = useRef(false);
  useEffect(() => { if (settings && !loaded.current) { loaded.current = true; setLayoutState(savedLayout || {}); } }, [settings, savedLayout]);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const setLayout = (l: CatalogueLayout) => {
    setLayoutState(l);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { if (settings?.id) db.settings.update(settings.id, { catalogueLayout: l }).catch(() => toast.error(t("failed"))); }, 300);
  };

  const locale = docLang === "ar" ? "ar" : docLang;
  const allCats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) counts.set((p.category || "").trim(), (counts.get((p.category || "").trim()) || 0) + 1);
    return orderCategories([...counts.keys()], locale).map((name) => ({ name, count: counts.get(name)! }));
  }, [products, locale]);

  const selection = mode === "all" ? undefined : picked;
  const sections = useMemo(
    () => buildSectionsWithLayout(products, layout, { categories: selection, includeUnpriced, locale }),
    [products, layout, selection, includeUnpriced, locale],
  );
  const meta: CatalogueMeta = useMemo(() => ({
    lang: docLang,
    companyName: (settings?.companyName || "").trim() || "Trackit",
    logo: settings?.logo || undefined,
    phone: settings?.phone, address: settings?.address, email: settings?.email,
    currency: currencyFor(settings?.currency, docLang),
    dateLabel: new Date().toLocaleDateString(docLang === "ar" ? "ar-MA-u-nu-latn" : docLang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" }),
    totalProducts: sections.reduce((n, s) => n + s.items.length, 0),
    totalCategories: sections.length,
  }), [docLang, settings, sections]);
  const pages = useMemo(() => (sections.length ? renderPages(paginate(sections), meta) : []), [sections, meta]);

  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  const canRun = pages.length > 0 && !busy;
  const fileName = `${t("file")}-${(meta.companyName || "trackit").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.pdf`;

  const makePdf = async () => {
    const { renderCataloguePdf } = await import("@/lib/catalogue/pdf");
    const id = toast.loading(t("generating", { n: 1, total: pages.length }));
    try {
      const blob = await renderCataloguePdf(pages, docLang, `${meta.companyName} — Catalogue`, (n, total) =>
        toast.loading(t("generating", { n: Math.min(n + 1, total), total }), { id }));
      toast.dismiss(id);
      return blob;
    } catch (e) {
      toast.error(t("failed"), { id });
      throw e;
    }
  };
  const run = (kind: "pdf" | "print" | "share") => async () => {
    setBusy(kind);
    try {
      if (kind === "print") {
        const { printCatalogue } = await import("@/lib/catalogue/pdf");
        await printCatalogue(pages, docLang, meta.companyName);
        return;
      }
      const blob = await makePdf();
      if (kind === "share") {
        const file = new File([blob], fileName, { type: "application/pdf" });
        if (canShareFiles(file)) {
          try { await navigator.share({ files: [file], title: meta.companyName }); return; } catch (e) {
            if ((e as DOMException)?.name === "AbortError") return;
          }
        }
      }
      const { saveCataloguePdf } = await import("@/lib/catalogue/pdf");
      if ((await saveCataloguePdf(blob, fileName)) === "saved") toast.success(t("saved"));
    } catch { /* toast already shown */ } finally { setBusy(null); }
  };

  const Btn = ({ icon: I, label, k, variant }: { icon: any; label: string; k: "pdf" | "print" | "share"; variant?: "hero" | "outline" }) => (
    <Button variant={variant || "outline"} size="lg" disabled={!canRun} onClick={run(k)} data-testid={`cat-${k}`}>
      {busy === k ? <Loader2 className="w-4 h-4 animate-spin" /> : <I className="w-4 h-4" />} {label}
    </Button>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="lg" onClick={() => setManage(true)} data-testid="cat-manage"><ListOrdered className="w-4 h-4" /> {uiLang === "ar" ? "ترتيب الكتالوج" : uiLang === "fr" ? "Organiser" : "Arrange"}</Button>
            <Btn icon={Printer} label={t("print")} k="print" />
            <Btn icon={Share2} label={t("share")} k="share" />
            <Btn icon={Download} label={t("generate")} k="pdf" variant="hero" />
          </div>
        }
      />

      <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold"><BookOpen className="w-4 h-4" /> {t("step1")}</div>
          <Segmented value={mode} onChange={setMode}
            options={[{ value: "all", label: t("allCats") }, { value: "pick", label: t("pickCats") }]} />
        </div>

        {mode === "pick" && (
          <div>
            <div className="flex gap-3 text-sm mb-2">
              <button type="button" className="text-primary hover:underline" onClick={() => setPicked(allCats.map((c) => c.name))}>{t("selectAll")}</button>
              <button type="button" className="text-muted-foreground hover:underline" onClick={() => setPicked([])}>{t("clear")}</button>
              <span className="text-muted-foreground">{picked.length} {t("selected")}</span>
            </div>
            <div className="flex flex-wrap gap-2" data-testid="cat-chips">
              {allCats.map((c) => {
                const on = picked.includes(c.name);
                return (
                  <button key={c.name || "_"} type="button" onClick={() => toggle(c.name)} aria-pressed={on}
                    className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
                      on ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-muted")}>
                    {on && <Check className="w-3.5 h-3.5" />}
                    {c.name ? c.name : t("uncategorized")}
                    <span className="opacity-60 text-xs">{c.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-4">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t("docLang")}</span>
            <Segmented value={docLang} onChange={setDocLang}
              options={[{ value: "ar", label: "العربية" }, { value: "fr", label: "Français" }, { value: "en", label: "English" }]} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={includeUnpriced} onChange={(e) => setIncludeUnpriced(e.target.checked)} />
            {t("includeUnpriced")}
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{t("orderNote")} {t("noteNoCost")}</p>
      </div>

      <CatalogueManager open={manage} onOpenChange={setManage} products={products} layout={layout} onChange={setLayout}
        lang={uiLang as "ar" | "fr" | "en"} locale={locale} includeUnpriced={includeUnpriced} />

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold">{t("preview")}</h2>
          <span className="text-sm text-muted-foreground">
            {pages.length} {t("pages")} · {meta.totalProducts} {t("products")}
          </span>
        </div>
        {pages.length ? (
          <div className="rounded-2xl bg-muted/50 p-4 sm:p-6"><PagePreview pages={pages} lang={docLang} /></div>
        ) : (
          <div className="glass-card rounded-2xl p-10 text-center text-muted-foreground" data-testid="cat-empty">
            {mode === "pick" && !picked.length ? t("pickAtLeast") : t("empty")}
          </div>
        )}
      </div>
    </div>
  );
}
