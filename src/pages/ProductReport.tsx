import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Printer, Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { db, lowStockLimit } from "@/lib/db";
import { useProducts, useSettings } from "@/lib/live-store";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/catalogue-pdf";
import { geometry, resolveStyle, orderCategories } from "@/lib/catalogue/model";
import { buildPages } from "@/lib/catalogue/pages";
import { renderPages, wrapDoc, catalogueCss, type CatLang, type CatalogueMeta } from "@/lib/catalogue/render";
import { coverCollage, currencyFor } from "@/lib/catalogue/meta";
import { PRESETS, applyFilters, buildReportSections, defaultReport, deleteReport, presetConfig, reportStyle, saveReport, selectProducts, type ProductReportConfig, type SavedProductReport } from "@/lib/catalogue/product-report";
import { PR } from "@/locales/product-report";

const mmPx = (mm: number) => (mm * 96) / 25.4;
const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

export default function ProductReport() {
  const { lang: uiLang } = useT(dict);
  const L = (["ar", "fr", "en"].includes(uiLang) ? uiLang : "en") as CatLang;
  const x = PR[L];
  const products = useProducts();
  const settings = useSettings();
  const [cfg, setCfg] = useState<ProductReportConfig>(defaultReport());
  const [saved, setSaved] = useState<SavedProductReport[]>([]);
  const [savedId, setSavedId] = useState("");
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const loaded = useRef(false);
  useEffect(() => { if (settings && !loaded.current) { loaded.current = true; setSaved(settings.productReports || []); } }, [settings]);

  const mergeCfg = (c: ProductReportConfig): ProductReportConfig => { const d = defaultReport(); return { ...d, ...structuredClone(c), show: { ...d.show, ...c.show }, style: { ...d.style, ...c.style }, notes: { ...(c.notes || {}) } }; };
  const patch = (p: Partial<ProductReportConfig>) => setCfg((c) => ({ ...c, ...p }));
  const patchShow = (k: keyof ProductReportConfig["show"], v: boolean) => setCfg((c) => ({ ...c, show: { ...c.show, [k]: v } }));
  const patchStyle = (p: Partial<ProductReportConfig["style"]>) => setCfg((c) => ({ ...c, style: { ...c.style, ...p } }));
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((a) => a !== v) : [...arr, v]);

  const locale = L;
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of products) n.set((p.category || "").trim(), (n.get((p.category || "").trim()) || 0) + 1);
    return orderCategories([...n.keys()], locale).map((c) => ({ name: c, count: n.get(c)! }));
  }, [products, locale]);

  const lowLimit = (p: { minStock?: number }) => lowStockLimit(p, settings);
  const sections = useMemo(() => buildReportSections(products, cfg, lowLimit, locale), [products, cfg, settings, locale]);
  const style = useMemo(() => resolveStyle({ ...reportStyle(cfg), title: (cfg.style.title || "").trim() || x.title }), [cfg, x.title]);
  const geo = useMemo(() => geometry(style), [style]);
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const meta: CatalogueMeta = useMemo(() => ({
    lang: L, style, companyName: (settings?.companyName || "").trim() || "Trackit", logo: settings?.logo || undefined,
    phone: settings?.phone, address: settings?.address, email: settings?.email, currency: currencyFor(settings?.currency, L), lowDefault: settings?.lowStockThreshold,
    dateLabel: new Date().toLocaleDateString(L === "ar" ? "ar-MA-u-nu-latn" : L === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" }),
    totalProducts: total, totalCategories: sections.length, collage: coverCollage(sections), geo,
  }), [L, style, settings, sections, geo, total]);
  const pages = useMemo(() => (sections.length ? renderPages(buildPages(sections, geo, {}), meta) : []), [sections, meta, geo]);

  const hostRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => { const el = hostRef.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, []);
  const PX_W = mmPx(geo.w), PX_H = mmPx(geo.h);
  const pcols = w >= 900 ? 3 : w >= 560 ? 2 : 1;
  const scale = w ? Math.min(1, (w - 20 * (pcols - 1)) / pcols / PX_W) : 0.4;

  const persist = (list: SavedProductReport[]) => { setSaved(list); if (settings?.id) db.settings.update(settings.id, { productReports: list }).catch(() => toast.error(x.saveFail)); };
  const onSave = () => { const r = saveReport(saved, savedId || undefined, name || x.untitled, cfg); persist(r.list); setSavedId(r.id); toast.success(x.saved); };
  const onLoad = (id: string) => {
    setSavedId(id);
    if (id.startsWith("preset:")) { setCfg(presetConfig(id.slice(7))); setName(PRESETS.find((p) => p.id === id.slice(7))!.names[L]); return; }
    const r = saved.find((s) => s.id === id); if (r) { setCfg(mergeCfg(r.config)); setName(r.name); }
  };
  const onDelete = () => { if (savedId && !savedId.startsWith("preset:")) { persist(deleteReport(saved, savedId)); setSavedId(""); } };

  const fileName = `${x.file}-${(meta.companyName || "trackit").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.pdf`;
  const makePdf = async () => {
    const { renderCataloguePdf, saveCataloguePdf } = await import("@/lib/catalogue/pdf");
    setBusy("pdf");
    try {
      const blob = await renderCataloguePdf(pages, L, `${meta.companyName} — ${x.title}`, geo, style.theme);
      if ((await saveCataloguePdf(blob, fileName)) === "saved") toast.success(x.saved);
    } catch { toast.error(x.saveFail); } finally { setBusy(null); }
  };
  const doPrint = async () => { setBusy("print"); try { const { printCatalogue } = await import("@/lib/catalogue/pdf"); await printCatalogue(pages, L, meta.companyName, geo, style.theme); } finally { setBusy(null); } };

  const needle = search.trim().toLowerCase();
  const pickable = products.filter((p) => !needle || p.name.toLowerCase().includes(needle)).slice(0, 200);
  const selectedList = useMemo(() => applyFilters(selectProducts(products, cfg), cfg, lowLimit), [products, cfg, settings]);
  const selectedCount = selectProducts(products, cfg).length;
  const num = (v: string) => (v === "" ? undefined : Number(v));

  return (
    <div className="space-y-4" data-testid="product-report">
      <PageHeader title={x.title} subtitle={x.subtitle} />
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="space-y-3 rounded-2xl border border-border p-3 text-sm">
          <section className="space-y-1.5">
            <span className="eyebrow">{x.configs}</span>
            <select data-testid="pr-saved" className={sel + " w-full"} value={savedId} onChange={(e) => onLoad(e.target.value)}>
              <option value="">—</option>
              <optgroup label={x.presets}>{PRESETS.map((p) => <option key={p.id} value={"preset:" + p.id}>{p.names[L]}</option>)}</optgroup>
              {saved.length > 0 && <optgroup label={x.mine}>{saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
            </select>
            <div className="flex gap-1.5">
              <Input data-testid="pr-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder={x.configName} />
              <Button variant="secondary" data-testid="pr-save" onClick={onSave} aria-label={x.save}><Save className="w-4 h-4" /></Button>
              <Button variant="ghost" data-testid="pr-delete" onClick={onDelete} aria-label={x.del}><Trash2 className="w-4 h-4" /></Button>
            </div>
          </section>

          <section className="space-y-1.5">
            <span className="eyebrow">{x.selection}</span>
            <select data-testid="pr-mode" className={sel + " w-full"} value={cfg.mode} onChange={(e) => patch({ mode: e.target.value as ProductReportConfig["mode"] })}>
              {(["all", "categories", "products", "mixed"] as const).map((m) => <option key={m} value={m}>{x.modes[m]}</option>)}
            </select>
            {(cfg.mode === "categories" || cfg.mode === "mixed") && (
              <div className="max-h-36 overflow-y-auto rounded-lg border border-border p-1.5 space-y-0.5" data-testid="pr-cats">
                {cats.map((c, i) => (
                  <label key={c.name} className="flex items-center gap-2"><input type="checkbox" data-testid={`pr-cat-${i}`} checked={cfg.categories.includes(c.name)} onChange={() => patch({ categories: toggle(cfg.categories, c.name) })} />
                    <span className="flex-1 truncate">{c.name || x.uncat}</span><span className="text-xs text-muted-foreground num">{c.count}</span></label>
                ))}
              </div>
            )}
            {(cfg.mode === "products" || cfg.mode === "mixed") && (
              <div className="space-y-1">
                <Input data-testid="pr-search" maxLength={200} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={x.search} />
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border p-1.5 space-y-0.5" data-testid="pr-prods">
                  {pickable.map((p) => (
                    <label key={String(p.id)} className="flex items-center gap-2"><input type="checkbox" data-testid={`pr-prod-${p.id}`} checked={cfg.productIds.includes(String(p.id))} onChange={() => patch({ productIds: toggle(cfg.productIds, String(p.id)) })} />
                      <span className="flex-1 truncate">{p.name}</span><span className="text-xs text-muted-foreground">{p.category}</span></label>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground" data-testid="pr-count">{x.count(selectedCount, total)}</p>
          </section>

          <section className="space-y-1.5">
            <span className="eyebrow">{x.filters}</span>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.basis}</span>
                <select data-testid="pr-basis" className={sel + " w-full"} value={cfg.basis} onChange={(e) => patch({ basis: e.target.value as ProductReportConfig["basis"] })}><option value="sale">{x.sale}</option><option value="purchase">{x.purchase}</option></select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.stockF}</span>
                <select data-testid="pr-stock" className={sel + " w-full"} value={cfg.stock} onChange={(e) => patch({ stock: e.target.value as ProductReportConfig["stock"] })}>{(["all", "in", "low", "out"] as const).map((k) => <option key={k} value={k}>{x.stockOpts[k]}</option>)}</select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.min}</span><Input data-testid="pr-min" type="number" min={0} value={cfg.min ?? ""} onChange={(e) => patch({ min: num(e.target.value) })} /></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.max}</span><Input data-testid="pr-max" type="number" min={0} value={cfg.max ?? ""} onChange={(e) => patch({ max: num(e.target.value) })} /></label>
            </div>
          </section>

          <section className="space-y-1.5">
            <span className="eyebrow">{x.display}</span>
            <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.prices}</span>
              <select data-testid="pr-prices" className={sel + " w-full"} value={cfg.prices} onChange={(e) => patch({ prices: e.target.value as ProductReportConfig["prices"] })}>{(["sale", "purchase", "both", "none"] as const).map((k) => <option key={k} value={k}>{x.priceOpts[k]}</option>)}</select></label>
            {(cfg.prices === "purchase" || cfg.prices === "both") && <p className="text-xs text-amber-700" data-testid="pr-cost-warn">{x.costWarn}</p>}
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {(["image", "name", "sku", "cat", "unit", "qty"] as const).map((k) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" data-testid={`pr-show-${k}`} checked={cfg.show[k]} onChange={(e) => patchShow(k, e.target.checked)} />{x.shows[k]}</label>
              ))}
              <label className="flex items-center gap-2 col-span-2"><input type="checkbox" data-testid="pr-group" checked={cfg.groupByCategory} onChange={(e) => patch({ groupByCategory: e.target.checked })} />{x.group}</label>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              <label className="flex items-center gap-2"><input type="checkbox" data-testid="pr-show-low" checked={cfg.show.low} onChange={(e) => patchShow("low", e.target.checked)} />{x.lowB}</label>
              <label className="flex items-center gap-2"><input type="checkbox" data-testid="pr-show-desc" checked={cfg.show.desc} onChange={(e) => patchShow("desc", e.target.checked)} />{x.descB}</label>
              <label className="flex items-center gap-2 col-span-2"><input type="checkbox" data-testid="pr-p2" checked={cfg.p2} onChange={(e) => patch({ p2: e.target.checked })} />{x.p2}</label>
            </div>
            {cfg.p2 && (
              <div className="flex flex-wrap items-center gap-2" data-testid="pr-p2-box">
                <Input data-testid="pr-p2-pct" type="number" step="0.5" min={-90} max={500} className="w-20" value={cfg.style.p2Pct ?? 10} onChange={(e) => patchStyle({ p2Pct: Number(e.target.value) })} aria-label={x.p2pct} />
                <select data-testid="pr-p2-style" className={sel} aria-label={x.p2style} value={cfg.style.p2Style || "stacked"} onChange={(e) => patchStyle({ p2Style: e.target.value as "stacked" })}>{(["stacked", "inline", "badge", "strike"] as const).map((k) => <option key={k} value={k}>{x.p2styles[k]}</option>)}</select>
                <Input data-testid="pr-p2-label" maxLength={200} className="w-40" placeholder={x.p2label} value={cfg.style.p2Label || ""} onChange={(e) => patchStyle({ p2Label: e.target.value })} />
              </div>
            )}
            {cfg.show.desc && (
              <div className="space-y-1" data-testid="pr-notes">
                <p className="text-xs text-muted-foreground">{x.notesHint}</p>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border p-1.5 space-y-1">
                  {selectedList.slice(0, 200).map((p) => (
                    <label key={String(p.id)} className="flex items-center gap-2"><span className="w-28 truncate text-xs">{p.name}</span>
                      <Input data-testid={`pr-note-${p.id}`} maxLength={200} value={cfg.notes[String(p.id)] || ""} onChange={(e) => patch({ notes: { ...cfg.notes, [String(p.id)]: e.target.value } })} /></label>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{x.noDesc}</p>
          </section>

          <section className="space-y-1.5">
            <span className="eyebrow">{x.layout}</span>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.format}</span>
                <select data-testid="pr-format" className={sel + " w-full"} value={cfg.style.format} onChange={(e) => patchStyle({ format: e.target.value as "a4" })}><option value="a4">A4</option><option value="a3">A3</option><option value="letter">Letter</option></select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.orient}</span>
                <select data-testid="pr-orient" className={sel + " w-full"} value={cfg.style.orientation} onChange={(e) => patchStyle({ orientation: e.target.value as "portrait" })}><option value="portrait">{x.portrait}</option><option value="landscape">{x.landscape}</option></select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.cols}</span>
                <select data-testid="pr-cols" className={sel + " w-full"} value={cfg.style.cols} onChange={(e) => patchStyle({ cols: Number(e.target.value) })}>{[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.imgSize}</span>
                <select data-testid="pr-imgsize" className={sel + " w-full"} value={cfg.style.imageSize} onChange={(e) => patchStyle({ imageSize: e.target.value as "m" })}>{(["s", "m", "l"] as const).map((k) => <option key={k} value={k}>{x.sizes[k]}</option>)}</select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.spacing}</span>
                <select data-testid="pr-spacing" className={sel + " w-full"} value={cfg.style.spacing} onChange={(e) => patchStyle({ spacing: e.target.value as "normal" })}>{(["compact", "normal", "airy"] as const).map((k) => <option key={k} value={k}>{x.spacings[k]}</option>)}</select></label>
              <label className="space-y-0.5 block"><span className="text-xs text-muted-foreground">{x.margin}</span>
                <select data-testid="pr-margin" className={sel + " w-full"} value={cfg.style.margin} onChange={(e) => patchStyle({ margin: e.target.value as "m" })}>{(["s", "m", "l"] as const).map((k) => <option key={k} value={k}>{x.sizes[k]}</option>)}</select></label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" data-testid="pr-cover" checked={!!cfg.style.cover} onChange={(e) => patchStyle({ cover: e.target.checked })} />{x.cover}</label>
            <Input data-testid="pr-title" maxLength={200} value={cfg.style.title || ""} onChange={(e) => patchStyle({ title: e.target.value })} placeholder={x.titleIn} />
          </section>
        </div>

        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button data-testid="pr-pdf" disabled={!pages.length || !!busy} onClick={makePdf}>{busy === "pdf" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} PDF</Button>
            <Button variant="secondary" data-testid="pr-print" disabled={!pages.length || !!busy} onClick={doPrint}><Printer className="w-4 h-4" /> {x.print}</Button>
            <span className="text-xs text-muted-foreground" data-testid="pr-pages">{x.pages(pages.length)}</span>
          </div>
          <div ref={hostRef} className="rounded-2xl bg-muted/50 p-4">
            {pages.length === 0 ? <p className="text-center text-muted-foreground py-10" data-testid="pr-empty">{x.empty}</p> : (
              <>
                <style>{catalogueCss(geo, style.theme)}</style>
                <div className="flex flex-wrap justify-center gap-5" data-testid="pr-preview">
                  {pages.map((html, i) => (
                    <div key={i} className="shadow-md border border-border bg-white" data-page={i + 1} style={{ width: PX_W * scale, height: PX_H * scale, overflow: "hidden", direction: "ltr" }}>
                      <div style={{ width: PX_W, height: PX_H, transform: `scale(${scale})`, transformOrigin: "top left" }} dangerouslySetInnerHTML={{ __html: wrapDoc(html, L) }} />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
