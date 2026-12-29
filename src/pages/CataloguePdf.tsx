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
import { buildSectionsWithLayout, layoutSections, moveProductInLayout, moveSectionInLayout, orderCategories, paginate, geometry, resolveStyle, type CatalogueLayout, type CatalogueStyle, type Geo } from "@/lib/catalogue/model";
import { renderPages, wrapDoc, catalogueCss, type CatLang, type CatalogueMeta } from "@/lib/catalogue/render";
import { Input } from "@/components/ui/input";
import { Eye } from "lucide-react";
import { canShareFiles, confirmAction } from "@/lib/platform";
import { CX, CP } from "@/locales/catalogue-multi";
import { addPage, deletePage, disableManualPages, enableManualPages, movePage, moveProductToPage, moveSectionToPage, pageCounts, renamePage, buildPages } from "@/lib/catalogue/pages";
import { resolveCatalogues, activeOf, createCatalogue, duplicateCatalogue, updateCatalogue, deleteCatalogue, type SavedCatalogue } from "@/lib/catalogue/store";
import { cn } from "@/lib/utils";
import { coverCollage, currencyFor } from "@/lib/catalogue/meta";

const mmPx = (mm: number) => (mm * 96) / 25.4;

const PX = {
  ar: { id: "رقم المنتج", qty: "الكمية في المخزون", cost: "سعر الشراء (داخلي)", sku: "المرجع", preset: "قوالب جاهزة", pCustomer: "قائمة أسعار للزبناء", pMin: "صورة + اسم فقط", pInternal: "داخلي (كل المعلومات)", costWarn: "تنبيه: سعر الشراء سري — لا ترسل هذا الكتالوج للزبناء." },
  fr: { id: "N° produit", qty: "Quantité en stock", cost: "Prix d'achat (interne)", sku: "Référence", preset: "Modèles prêts", pCustomer: "Liste de prix clients", pMin: "Photo + nom seulement", pInternal: "Interne (tout)", costWarn: "Attention : le prix d'achat est confidentiel — ne pas envoyer ce catalogue aux clients." },
  en: { id: "Product no.", qty: "Stock quantity", cost: "Purchase price (internal)", sku: "SKU / reference", preset: "Quick presets", pCustomer: "Customer price list", pMin: "Photo + name only", pInternal: "Internal (everything)", costWarn: "Warning: purchase prices are confidential — do not send this catalogue to customers." },
} as const;

const DX = {
  ar: { design: "التصميم والتخطيط", title: "عنوان الكتالوج", subtitle: "عنوان فرعي", format: "حجم الصفحة", orient: "الاتجاه", portrait: "عمودي", landscape: "أفقي", cols: "منتجات في السطر", image: "حجم الصورة", text: "حجم النص", spacing: "التباعد", s: "صغير", m: "متوسط", l: "كبير", compact: "مضغوط", normal: "عادي", airy: "واسع", theme: "السمة", orange: "أبيض وبرتقالي", classic: "كلاسيكي", cover: "صفحة الغلاف", dndHint: "اضغط مطولاً على بطاقة منتج (أو اسحبها بالماوس) ثم أفلتها في المكان المطلوب. اسحب عنوان القسم لتغيير ترتيب الأقسام. زر ✕ يخفي المنتج من الكتالوج دون حذفه.", hidden: "منتجات مخفية", showAll: "إظهار الكل", show: "المعلومات المعروضة", image_: "الصورة", name: "الاسم", price: "الثمن", unit: "الوحدة" },
  fr: { design: "Design et mise en page", title: "Titre du catalogue", subtitle: "Sous-titre", format: "Format de page", orient: "Orientation", portrait: "Portrait", landscape: "Paysage", cols: "Produits par ligne", image: "Taille de l'image", text: "Taille du texte", spacing: "Espacement", s: "Petit", m: "Moyen", l: "Grand", compact: "Compact", normal: "Normal", airy: "Aéré", theme: "Thème", orange: "Blanc et orange", classic: "Classique", cover: "Page de couverture", dndHint: "Maintenez une carte produit (ou glissez-la à la souris) puis déposez-la où vous voulez. Glissez le titre d'une section pour la déplacer. Le bouton ✕ masque le produit du catalogue sans le supprimer.", hidden: "Produits masqués", showAll: "Tout afficher", show: "Informations affichées", image_: "Image", name: "Nom", price: "Prix", unit: "Unité" },
  en: { design: "Design & layout", title: "Catalogue title", subtitle: "Subtitle", format: "Page format", orient: "Orientation", portrait: "Portrait", landscape: "Landscape", cols: "Products per row", image: "Image size", text: "Text size", spacing: "Spacing", s: "Small", m: "Medium", l: "Large", compact: "Compact", normal: "Normal", airy: "Airy", theme: "Theme", orange: "White & orange", classic: "Classic", cover: "Cover page", dndHint: "Press and hold a product card (or drag it with the mouse), then drop it where you want. Drag a section title to move the whole section. The ✕ button hides a product from the catalogue without deleting it.", hidden: "Hidden products", showAll: "Show all", show: "Displayed information", image_: "Image", name: "Name", price: "Price", unit: "Unit" },
} as const;

const PREVIEW_CSS = `
.kt-dnd{position:relative;cursor:grab;user-select:none;-webkit-user-select:none;touch-action:pan-y;-webkit-touch-callout:none}
.kt-dnd-h{cursor:grab;user-select:none;-webkit-user-select:none;touch-action:pan-y}
.kt-dnd:hover{outline:.5mm solid var(--accent)}
.kt-dnd-h:hover{outline:.5mm dashed var(--accent)}
.kt-mv{--hs:max(7mm,calc(38px / var(--sc,1)));width:var(--hs);height:var(--hs);border-radius:50%;border:0;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;cursor:grab;padding:0;touch-action:none;box-shadow:0 .4mm 1.2mm rgba(0,0,0,.35);z-index:4;flex:none}
.kt-dnd>.kt-mv{position:absolute;top:1.2mm;inset-inline-end:1.2mm}
.kt-head .kt-mv{margin-inline-start:auto;background:#fff;color:var(--deep)}
.kt-picked{outline:.9mm solid var(--accent)!important;box-shadow:0 0 0 1.6mm rgba(242,140,30,.4)!important}
.kt-mv.on{background:var(--ink);outline:.6mm solid #fff}
[data-picking="1"] .kt-dnd,[data-picking="1"] .kt-dnd-h{cursor:copy}
.kt-x{position:absolute;top:1.2mm;inset-inline-end:calc(var(--hs,7mm) + 2.4mm);width:calc(var(--hs,7mm) * .8);height:calc(var(--hs,7mm) * .8);border-radius:50%;border:0;background:rgba(31,36,48,.78);color:#fff;font-size:3.2mm;line-height:6mm;padding:0;cursor:pointer;opacity:0;z-index:3}
.kt-dnd:hover .kt-x{opacity:1}
@media (hover:none){.kt-x{opacity:.85}}
.kt-dnd{--hs:max(7mm,calc(38px / var(--sc,1)))}
.kt-src{opacity:.3}
`;

type DropTarget =
  | { kind: "product"; key: string; before: string | null; page?: string; rect: { x: number; y: number; w: number; h: number } }
  | { kind: "section"; before: string | null; rect: { x: number; y: number; w: number; h: number } };

/**
 * Scaled, real page layout: the same HTML/CSS the PDF and the printer use, plus direct manipulation:
 * press-and-hold (touch) or drag (mouse) a product card / section heading, drop it where you want.
 */
function PagePreview({ pages, lang, geo, theme, hints, onMoveProduct, onMoveSection, onHide }: {
  pages: string[]; lang: CatLang; geo: Geo; theme: "orange" | "classic"; hints: { pick: (n: string) => string; cancel: string; done: string };
  onMoveProduct: (id: string, key: string, before: string | null, page?: string) => void;
  onMoveSection: (key: string, before: string | null) => void;
  onHide: (id: string) => void;
}) {
  const PX_W = mmPx(geo.w), PX_H = mmPx(geo.h);
  const host = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [dragging, setDragging] = useState(false);
  const [picked, setPicked] = useState<null | { name: string }>(null);
  const cancelPickRef = useRef<() => void>(() => {});
  const pickRef = useRef<null | { kind: "product" | "section"; id: string; key: string; name: string }>(null);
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
  const scaleRef = useRef(scale); scaleRef.current = scale;
  const cb = useRef({ onMoveProduct, onMoveSection, onHide }); cb.current = { onMoveProduct, onMoveSection, onHide };
  useEffect(() => { if (pickRef.current) cancelPickRef.current(); }, [pages]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const rtl = lang === "ar";
    let st: null | { handle?: boolean; src: HTMLElement; kind: "product" | "section"; id: string; key: string; sx: number; sy: number; pid: number; touch: boolean; timer?: ReturnType<typeof setTimeout>; active: boolean; ghost?: HTMLElement; ox: number; oy: number; target: DropTarget | null; px: number; py: number; scroller?: ReturnType<typeof setInterval> } = null;
    let suppressClick = false;

    const rectOf = (r: DOMRect) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
    const cardsOf = (key: string) => [...el.querySelectorAll<HTMLElement>(`.kt-dnd[data-sec="${CSS.escape(key)}"]`)];
    const sectionKeys = () => { const out: string[] = []; el.querySelectorAll<HTMLElement>(".kt-dnd-h").forEach((h) => { const k = h.dataset.sec ?? ""; if (!out.includes(k)) out.push(k); }); return out; };

    // "tap to move": the handle (⋮⋮) picks an item up, the next tap on a spot drops it there — no long-press or dragging needed
    const findSrc = (pk: NonNullable<typeof pickRef.current>): HTMLElement | null =>
      pk.kind === "product" ? el.querySelector<HTMLElement>(`.kt-dnd[data-pid="${CSS.escape(pk.id)}"]`) : el.querySelector<HTMLElement>(`.kt-dnd-h[data-sec="${CSS.escape(pk.key)}"]`);
    const pickDesc = () => { const pk = pickRef.current; if (!pk) return null; const src = findSrc(pk); return src ? { src, kind: pk.kind, key: pk.key, id: pk.id } : null; };
    const clearPick = () => {
      el.querySelectorAll(".kt-picked").forEach((n) => n.classList.remove("kt-picked"));
      el.querySelectorAll(".kt-mv.on").forEach((n) => n.classList.remove("on"));
      pickRef.current = null; setPicked(null); setDrop(null); el.dataset.picking = "0";
    };
    cancelPickRef.current = clearPick;
    const setPick = (src: HTMLElement) => {
      clearPick();
      const kind = src.classList.contains("kt-dnd-h") ? "section" : "product";
      const name = (kind === "product" ? src.querySelector(".kt-name")?.textContent : src.querySelector("h2")?.textContent) || "";
      pickRef.current = { kind, id: src.dataset.pid ?? "", key: src.dataset.sec ?? "", name };
      src.classList.add("kt-picked"); src.querySelector(".kt-mv")?.classList.add("on");
      el.dataset.picking = "1"; setPicked({ name });
    };
    const compute = (x: number, y: number): DropTarget | null => {
      const d = st || pickDesc();
      if (!d) return null;
      const at = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!at || !el.contains(at)) return null;
      const tcard = at.closest<HTMLElement>(".kt-dnd");
      const thead = at.closest<HTMLElement>(".kt-dnd-h");
      if (d.kind === "product") {
        if (tcard && tcard !== d.src) {
          const r = tcard.getBoundingClientRect();
          const key = tcard.dataset.sec ?? "";
          const firstHalf = rtl ? x > r.left + r.width / 2 : x < r.left + r.width / 2;
          const list = cardsOf(key).filter((c) => c !== d.src);
          const i = list.indexOf(tcard);
          const before = firstHalf ? tcard.dataset.pid! : (list[i + 1]?.dataset.pid ?? null);
          const barX = firstHalf !== rtl ? r.left : r.right;
          return { kind: "product", key, before, page: tcard.closest<HTMLElement>("[data-mpage]")?.dataset.mpage, rect: { x: barX - 2, y: r.top, w: 4, h: r.height } };
        }
        if (thead) {
          const key = thead.dataset.sec ?? "";
          const first = cardsOf(key).filter((c) => c !== d.src)[0];
          const r = thead.getBoundingClientRect();
          return { kind: "product", key, before: first?.dataset.pid ?? null, page: thead.closest<HTMLElement>("[data-mpage]")?.dataset.mpage, rect: { x: r.left, y: r.bottom - 2, w: r.width, h: 4 } };
        }
        // empty area of a manual page: append to its last section
        const pg = at.closest<HTMLElement>("[data-mpage]");
        if (pg && pg.dataset.mpage) {
          const cards = [...pg.querySelectorAll<HTMLElement>(".kt-dnd")].filter((c) => c !== d.src);
          const lastC = cards[cards.length - 1];
          const key = lastC?.dataset.sec ?? d.key;
          const r = (lastC || pg).getBoundingClientRect();
          return { kind: "product", key, before: null, page: pg.dataset.mpage, rect: { x: r.left, y: r.bottom - 2, w: r.width, h: 4 } };
        }
        return null;
      }
      // section drag
      const refEl = thead || tcard;
      if (!refEl) return null;
      const key = refEl.dataset.sec ?? "";
      if (key === d.key) return null;
      const keys = sectionKeys();
      const head = el.querySelector<HTMLElement>(`.kt-dnd-h[data-sec="${CSS.escape(key)}"]`);
      const r = (head || refEl).getBoundingClientRect();
      const upper = thead ? true : y < refEl.getBoundingClientRect().top + refEl.getBoundingClientRect().height / 2;
      if (upper) return { kind: "section", before: key, rect: { x: r.left, y: r.top - 3, w: r.width, h: 5 } };
      const next = keys[keys.indexOf(key) + 1] ?? null;
      const cs = cardsOf(key); const last = cs[cs.length - 1]?.getBoundingClientRect() ?? r;
      return { kind: "section", before: next === d.key ? (keys[keys.indexOf(next) + 1] ?? null) : next, rect: { x: r.left, y: last.bottom - 2, w: r.width, h: 5 } };
    };

    const begin = () => {
      if (!st || st.active) return;
      st.active = true; setDragging(true);
      const r = st.src.getBoundingClientRect();
      st.ox = st.sx - r.left; st.oy = st.sy - r.top;
      const g = document.createElement("div");
      g.className = "kt-doc"; g.setAttribute("dir", rtl ? "rtl" : "ltr");
      const sc = scaleRef.current;
      g.style.cssText = `position:fixed;left:0;top:0;z-index:9999;pointer-events:none;width:${r.width / sc}px;transform-origin:0 0;transform:translate(${r.left}px,${r.top}px) scale(${sc});opacity:.92;box-shadow:0 10px 30px rgba(0,0,0,.35);border-radius:8px;`;
      const clone = st.src.cloneNode(true) as HTMLElement; clone.querySelector(".kt-x")?.remove(); clone.classList.remove("kt-dnd");
      clone.style.width = `${r.width / sc}px`;
      g.appendChild(clone); document.body.appendChild(g); st.ghost = g;
      st.src.classList.add("kt-src");
      document.documentElement.style.cursor = "grabbing";
      st.scroller = setInterval(() => { if (!st) return; if (st.py < 90) window.scrollBy(0, -18); else if (st.py > innerHeight - 90) window.scrollBy(0, 18); const t = compute(st.px, st.py); st.target = t; setDrop(t); }, 60);
    };
    const finish = (commit: boolean) => {
      if (!st) return;
      const s = st; st = null;
      clearTimeout(s.timer); clearInterval(s.scroller);
      s.ghost?.remove(); s.src.classList.remove("kt-src");
      document.documentElement.style.cursor = "";
      setDrop(null); setDragging(false);
      if (s.active) {
        suppressClick = true; setTimeout(() => (suppressClick = false), 0);
        const t = s.target;
        if (commit && t) { t.kind === "product" ? cb.current.onMoveProduct(s.id, t.key, t.before, t.page) : cb.current.onMoveSection(s.key, t.before); }
      }
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const t = e.target as HTMLElement;
      if (t.closest(".kt-x")) return;
      const card = t.closest<HTMLElement>(".kt-dnd"); const head = t.closest<HTMLElement>(".kt-dnd-h");
      const src = card || head; if (!src) return;
      const onHandle = !!t.closest(".kt-mv");
      if (pickRef.current && !onHandle) return; // while an item is picked, taps are drops (handled on click)
      const touch = e.pointerType !== "mouse" && !onHandle;
      st = { src, kind: card ? "product" : "section", id: card?.dataset.pid ?? "", key: src.dataset.sec ?? "", sx: e.clientX, sy: e.clientY, pid: e.pointerId, touch, handle: onHandle, active: false, ox: 0, oy: 0, target: null, px: e.clientX, py: e.clientY };
      if (touch) st.timer = setTimeout(begin, 350);
    };
    const move = (e: PointerEvent) => {
      if (!st && pickRef.current && e.pointerType === "mouse") { setDrop(compute(e.clientX, e.clientY)); return; }
      if (!st || e.pointerId !== st.pid) return;
      st.px = e.clientX; st.py = e.clientY;
      if (!st.active) {
        const d = Math.hypot(e.clientX - st.sx, e.clientY - st.sy);
        if (st.touch) { if (d > 10) { clearTimeout(st.timer); st = null; } return; }
        if (d > (st.handle ? 4 : 5)) { if (pickRef.current) clearPick(); begin(); } else return;
      }
      if (!st) return;
      if (st.ghost) st.ghost.style.transform = `translate(${e.clientX - st.ox}px,${e.clientY - st.oy}px) scale(${scaleRef.current})`;
      const t = compute(e.clientX, e.clientY); st.target = t; setDrop(t);
      if (e.cancelable) e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (st && e.pointerId === st.pid) {
        const s0 = st;
        if (!s0.active && s0.handle) { st = null; suppressClick = true; setTimeout(() => (suppressClick = false), 0); const same = pickRef.current && findSrc(pickRef.current) === s0.src; if (same) clearPick(); else setPick(s0.src); return; }
        finish(true);
      }
    };
    const cancel = (e: PointerEvent) => { if (st && e.pointerId === st.pid) finish(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && st?.active) { e.stopImmediatePropagation(); finish(false); } else if (e.key === "Escape" && pickRef.current) { e.stopImmediatePropagation(); clearPick(); } };
    const touchMove = (e: TouchEvent) => { if (st?.active && e.cancelable) e.preventDefault(); };
    const click = (e: MouseEvent) => {
      if (suppressClick) { e.stopPropagation(); e.preventDefault(); return; }
      if (pickRef.current && !(e.target as HTMLElement).closest(".kt-mv, [data-testid=cat-pick-banner]")) {
        e.stopPropagation(); e.preventDefault();
        const pk = pickRef.current; const t = compute(e.clientX, e.clientY);
        if (t) { clearPick(); if (t.kind === "product") cb.current.onMoveProduct(pk.id, t.key, t.before, t.page); else cb.current.onMoveSection(pk.key, t.before); }
        return;
      }
      const x = (e.target as HTMLElement).closest<HTMLElement>(".kt-x");
      if (x) { const c = x.closest<HTMLElement>(".kt-dnd"); if (c?.dataset.pid) cb.current.onHide(c.dataset.pid); }
    };
    const ctx = (e: Event) => { if ((e.target as HTMLElement).closest(".kt-dnd, .kt-dnd-h")) e.preventDefault(); };
    el.addEventListener("pointerdown", down);
    el.addEventListener("click", click, true);
    el.addEventListener("contextmenu", ctx);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    document.addEventListener("touchmove", touchMove, { passive: false });
    return () => {
      finish(false);
      el.removeEventListener("pointerdown", down); el.removeEventListener("click", click, true); el.removeEventListener("contextmenu", ctx);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true); document.removeEventListener("touchmove", touchMove);
    };
  }, [lang]);

  return (
    <div ref={host} className="w-full" data-dragging={dragging ? "1" : "0"} style={{ ["--sc" as string]: scale } as React.CSSProperties}>
      <style>{catalogueCss(geo, theme)}{PREVIEW_CSS}</style>
      <div className="flex flex-wrap justify-center" style={{ gap }} data-testid="cat-preview">
        {pages.map((html, i) => (
          <div key={i} className="shadow-md border border-border bg-white" data-page={i + 1}
            style={{ width: PX_W * scale, height: PX_H * scale, overflow: "hidden", direction: "ltr" }}>
            <div style={{ width: PX_W, height: PX_H, transform: `scale(${scale})`, transformOrigin: "top left" }}
              dangerouslySetInnerHTML={{ __html: wrapDoc(html, lang) }} />
          </div>
        ))}
      </div>
      {picked && (
        <div data-testid="cat-pick-banner" role="status" className="fixed bottom-4 inset-x-3 z-[9997] mx-auto max-w-xl flex items-center gap-3 rounded-2xl bg-foreground text-background px-4 py-3 shadow-xl text-sm">
          <span className="flex-1">{hints.pick(picked.name)}</span>
          <button type="button" data-testid="cat-pick-cancel" className="rounded-lg bg-background/15 px-3 py-1.5 font-semibold" onClick={() => cancelPickRef.current()}>{hints.cancel}</button>
        </div>
      )}
      {drop && <div data-testid="cat-drop-indicator" className="pointer-events-none fixed z-[9998] rounded bg-primary shadow-[0_0_0_2px_hsl(var(--background))]"
        style={{ left: drop.rect.x, top: drop.rect.y, width: drop.rect.w, height: drop.rect.h }} />}
    </div>
  );
}

export default function CataloguePdf() {
  const { t, lang: uiLang } = useT(dict);
  const products = useProducts();
  const settings = useSettings();
  const [mode, setMode] = useState<"all" | "pick">("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [docLang, setDocLangState] = useState<CatLang>(uiLang);
  const [includeUnpriced, setIncludeUnpriced] = useState(false);
  const [busy, setBusy] = useState<null | "pdf" | "print" | "share">(null);
  const [manage, setManage] = useState(false);
  // Independent catalogues live in the existing settings row (settings.catalogues). The legacy single
  // layout (settings.catalogueLayout) is only copied into the first catalogue, never altered.
  const cx = CX[(uiLang as "ar" | "fr" | "en")] || CX.en;
  const [cats, setCats] = useState<SavedCatalogue[]>([]);
  const [activeId, setActiveId] = useState("");
  const [layout, setLayoutState] = useState<CatalogueLayout>({});
  const catsRef = useRef<SavedCatalogue[]>([]);
  const activeRef = useRef("");
  const loaded = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const persist = (list: SavedCatalogue[], id: string) => {
    catsRef.current = list; activeRef.current = id;
    setCats(list); setActiveId(id);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { if (settings?.id) db.settings.update(settings.id, { catalogues: catsRef.current, activeCatalogueId: activeRef.current }).catch(() => toast.error(t("failed"))); }, 300);
  };
  useEffect(() => {
    if (!settings || loaded.current) return;
    loaded.current = true;
    const list = resolveCatalogues(settings.catalogues, settings.catalogueLayout, uiLang as CatLang, cx.defaultName);
    const a = activeOf(list, settings.activeCatalogueId);
    catsRef.current = list; activeRef.current = a.id;
    setCats(list); setActiveId(a.id); setLayoutState(a.layout || {}); setDocLangState(a.lang || (uiLang as CatLang));
  }, [settings]);
  const setLayout = (l: CatalogueLayout) => {
    setLayoutState(l);
    if (activeRef.current) persist(updateCatalogue(catsRef.current, activeRef.current, { layout: l }), activeRef.current);
  };
  const setDocLang = (v: CatLang) => {
    setDocLangState(v);
    if (activeRef.current) persist(updateCatalogue(catsRef.current, activeRef.current, { lang: v }), activeRef.current);
  };
  const switchTo = (id: string) => {
    const a = catsRef.current.find((c) => c.id === id); if (!a) return;
    setLayoutState(a.layout || {}); setDocLangState(a.lang); persist(catsRef.current, id);
  };
  const active = cats.find((c) => c.id === activeId);
  const onNew = () => { const r = createCatalogue(catsRef.current, `${cx.newName} ${catsRef.current.length + 1}`, docLang); setLayoutState({}); persist(r.list, r.id); };
  const onDup = () => { if (!active) return; const r = duplicateCatalogue(catsRef.current, active.id, `${cx.copyOf} ${active.name}`); const c = r.list.find((x) => x.id === r.id)!; setLayoutState(c.layout); persist(r.list, r.id); };
  const onDel = async () => {
    if (!active) return;
    if (cats.length <= 1) { toast.error(cx.lastOne); return; }
    if (!(await confirmAction(cx.confirmDel))) return;
    const list = deleteCatalogue(catsRef.current, active.id); const n = list[0];
    setLayoutState(n.layout || {}); setDocLangState(n.lang); persist(list, n.id);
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
  const style = useMemo(() => resolveStyle(layout.style), [layout.style]);
  const geo = useMemo(() => geometry(style), [style]);
  const setStyle = (patch: Partial<CatalogueStyle>) => setLayout({ ...layout, style: { ...(layout.style || {}), ...patch } });
  const dx = DX[(uiLang as "ar" | "fr" | "en")] || DX.en;
  const cp = CP[(uiLang as "ar" | "fr" | "en")] || CP.en;
  const px = PX[(uiLang as "ar" | "fr" | "en")] || PX.en;
  const meta: CatalogueMeta = useMemo(() => ({
    lang: docLang, style,
    companyName: (settings?.companyName || "").trim() || "Trackit",
    logo: settings?.logo || undefined,
    phone: settings?.phone, address: settings?.address, email: settings?.email,
    currency: currencyFor(settings?.currency, docLang), lowDefault: settings?.lowStockThreshold,
    dateLabel: new Date().toLocaleDateString(docLang === "ar" ? "ar-MA-u-nu-latn" : docLang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" }),
    totalProducts: sections.reduce((n, s) => n + s.items.length, 0),
    totalCategories: sections.length,
    collage: coverCollage(sections),
    geo,
    sectionStyle: layout.sectionStyle,
  }), [docLang, settings, sections, style, geo, layout.sectionStyle]);
  const pgCounts = useMemo(() => pageCounts(layout, sections), [layout.pages, layout.pageOf, sections]);
  const printPages = useMemo(() => buildPages(sections, geo, layout), [sections, geo, layout.pages, layout.pageOf, layout.breakBefore]);
  const pages = useMemo(() => (sections.length ? renderPages(printPages, meta) : []), [sections, meta, geo, printPages]);
  // Preview = the very same pages plus drag handles / hide buttons (never part of the PDF or print output).
  const previewPages = useMemo(() => (sections.length ? renderPages(printPages, { ...meta, interactive: true }) : []), [sections, meta, geo, printPages]);
  const lopts = { includeUnpriced, locale };
  const onMoveProduct = (id: string, key: string, before: string | null, page?: string) => {
    let l = moveProductInLayout(products, layout, id, key, before, lopts);
    if (layout.pages && page) l = moveProductToPage(l, id, page);
    setLayout(l);
  };
  const onMoveSection = (key: string, before: string | null) => setLayout(moveSectionInLayout(products, layout, key, before, lopts));
  const onHide = (id: string) => setLayout({ ...layout, excluded: [...new Set([...(layout.excluded || []).map(String), id])] });
  const onShow = (id: string) => setLayout({ ...layout, excluded: (layout.excluded || []).map(String).filter((x) => x !== id) });
  const hiddenItems = useMemo(() => layoutSections(products, layout, lopts).flatMap((s) => s.items.filter((i) => i.excluded).map((i) => ({ id: String(i.id), name: i.name, section: s.title }))), [products, layout, includeUnpriced, locale]);


  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  const canRun = pages.length > 0 && !busy;
  const fileName = `${t("file")}-${(meta.companyName || "trackit").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.pdf`;

  const makePdf = async () => {
    const { renderCataloguePdf } = await import("@/lib/catalogue/pdf");
    const id = toast.loading(t("generating", { n: 1, total: pages.length }));
    try {
      const blob = await renderCataloguePdf(pages, docLang, `${meta.companyName} — Catalogue`, geo, style.theme, (n, total) =>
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
        await printCatalogue(pages, docLang, meta.companyName, geo, style.theme);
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

      <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3" data-testid="cat-bar">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm space-y-1 block min-w-[200px]"><span className="text-muted-foreground">{cx.mine} ({cats.length})</span>
            <select data-testid="cat-select" value={activeId} onChange={(e) => switchTo(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label className="text-sm space-y-1 block flex-1 min-w-[200px]"><span className="text-muted-foreground">{cx.name}</span>
            <Input data-testid="cat-name" value={active?.name || ""} maxLength={200} onChange={(e) => persist(updateCatalogue(catsRef.current, activeId, { name: e.target.value }), activeId)} /></label>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" data-testid="cat-new" onClick={onNew}>{cx.newCat}</Button>
            <Button variant="secondary" size="sm" data-testid="cat-dup" onClick={onDup}>{cx.dup}</Button>
            <Button variant="ghost" size="sm" className="text-destructive" data-testid="cat-del" onClick={onDel}>{cx.del}</Button>
          </div>
        </div>
        <label className="text-sm space-y-1 block"><span className="text-muted-foreground">{cx.desc}</span>
          <Input data-testid="cat-desc" value={active?.description || ""} maxLength={240} onChange={(e) => persist(updateCatalogue(catsRef.current, activeId, { description: e.target.value }), activeId)} /></label>
        <p className="text-xs text-muted-foreground">{cx.saved}</p>
      </div>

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

      <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3" data-testid="cat-card-design">
        <div className="eyebrow">{cp.card}</div>
        <div className="flex flex-wrap gap-3 text-sm">
          {([
            ["cardBorder", cp.border, [["none", cp.none], ["thin", cp.thin], ["medium", cp.medium], ["thick", cp.thick]]],
            ["cardBorderStyle", cp.border + " ·", [["solid", cp.solid], ["dashed", cp.dashed]]],
            ["cardBg", cp.bg, [["soft", cp.soft], ["white", cp.white], ["none", cp.transparent]]],
            ["align", cp.align, [["start", cp.start], ["center", cp.center], ["end", cp.end]]],
            ["fit", cp.fit, [["contain", cp.contain], ["cover", cp.cover]]],
            ["imageRatio", cp.ratio, [["square", cp.square], ["tall", cp.tall], ["wide", cp.wide]]],
            ["cardPad", cp.pad, [["s", cp.s], ["m", cp.m], ["l", cp.l]]],
            ["nameSize", cp.nameSize, [["s", cp.s], ["m", cp.m], ["l", cp.l]]],
            ["priceSize", cp.priceSize, [["s", cp.s], ["m", cp.m], ["l", cp.l]]],
          ] as [keyof CatalogueStyle, string, string[][]][]).map(([k, label, opts]) => (
            <label key={k} className="space-y-1 block"><span className="text-muted-foreground text-xs">{label}</span>
              <select data-testid={`cat-card-${k}`} value={String(style[k as keyof typeof style])} onChange={(e) => setStyle({ [k]: e.target.value } as Partial<CatalogueStyle>)} className="h-9 w-full min-w-[110px] rounded-md border border-input bg-background px-2 text-sm">
                {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
          ))}
        </div>
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3" data-testid="cat-pages">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="eyebrow">{cp.pages}</span>
          {!layout.pages
            ? <Button size="sm" variant="secondary" data-testid="cat-pages-enable" disabled={!printPages.length} onClick={() => setLayout(enableManualPages(layout, printPages, (n) => `${cp.pageN} ${n}`))}>{cp.manual}</Button>
            : <span className="flex gap-2"><Button size="sm" variant="secondary" data-testid="cat-page-add" onClick={() => setLayout(addPage(layout, `${cp.pageN} ${(layout.pages?.length || 0) + 1}`).layout)}>{cp.addPage}</Button>
              <Button size="sm" variant="ghost" data-testid="cat-pages-disable" onClick={() => setLayout(disableManualPages(layout))}>{cp.backAuto}</Button></span>}
        </div>
        {!layout.pages ? <p className="text-xs text-muted-foreground">{cp.auto}</p> : (
          <div className="space-y-1.5">
            {(layout.pages || []).map((pg, i, arr) => {
              const n = pgCounts[pg.id] || 0;
              return (
                <div key={pg.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-2 py-1.5" data-testid={`cat-page-row-${i}`}>
                  <span className="text-xs text-muted-foreground w-6 num">{i + 1}</span>
                  <Input className="h-8 flex-1 min-w-[140px]" maxLength={200} aria-label={cp.pageName} data-testid={`cat-page-name-${i}`} value={pg.name} onChange={(e) => setLayout(renamePage(layout, pg.id, e.target.value))} />
                  <span className="text-xs text-muted-foreground" data-testid={`cat-page-count-${i}`}>{n} {cp.products}{n === 0 ? ` · ${cp.emptyPg}` : ""}</span>
                  <Button size="sm" variant="ghost" disabled={i === 0} aria-label={cp.up} data-testid={`cat-page-up-${i}`} onClick={() => setLayout(movePage(layout, pg.id, -1))}>↑</Button>
                  <Button size="sm" variant="ghost" disabled={i === arr.length - 1} aria-label={cp.down} data-testid={`cat-page-down-${i}`} onClick={() => setLayout(movePage(layout, pg.id, 1))}>↓</Button>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={arr.length <= 1} title={cp.delHint} data-testid={`cat-page-del-${i}`} onClick={() => setLayout(deletePage(layout, pg.id))}>{cp.del}</Button>
                </div>
              );
            })}
            {(pgCounts[""] || 0) > 0 && <p className="text-xs text-amber-600" data-testid="cat-pages-unassigned">{cp.unassigned}: {pgCounts[""]}</p>}
            <p className="text-xs text-muted-foreground">{cp.delHint}</p>
          </div>
        )}
      </div>

      <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-4" data-testid="cat-design">
        <div className="font-semibold">{dx.design}</div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-sm space-y-1 block"><span className="text-muted-foreground">{dx.title}</span>
            <Input data-testid="cat-title" value={layout.style?.title || ""} onChange={(e) => setStyle({ title: e.target.value })} maxLength={200} /></label>
          <label className="text-sm space-y-1 block"><span className="text-muted-foreground">{dx.subtitle}</span>
            <Input data-testid="cat-subtitle" value={layout.style?.subtitle || ""} onChange={(e) => setStyle({ subtitle: e.target.value })} maxLength={240} /></label>
          <label className="text-sm space-y-1 block sm:col-span-2"><span className="text-muted-foreground">{cx.footer}</span>
            <Input data-testid="cat-footer" value={layout.style?.footer || ""} onChange={(e) => setStyle({ footer: e.target.value })} maxLength={160} placeholder={cx.footerPh} /></label>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <div className="flex items-center gap-2"><span className="text-muted-foreground">{dx.format}</span>
            <Segmented value={style.format} onChange={(v) => setStyle({ format: v })} options={[{ value: "a4", label: "A4" }, { value: "a3", label: "A3" }, { value: "letter", label: "Letter" }]} /></div>
          <div className="flex items-center gap-2"><span className="text-muted-foreground">{dx.orient}</span>
            <Segmented value={style.orientation} onChange={(v) => setStyle({ orientation: v })} options={[{ value: "portrait", label: dx.portrait }, { value: "landscape", label: dx.landscape }]} /></div>
          <div className="flex items-center gap-2" data-testid="cat-cols"><span className="text-muted-foreground">{dx.cols}</span>
            <Segmented value={String(style.cols)} onChange={(v) => setStyle({ cols: Number(v) })} options={[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))} /></div>
          <div className="flex items-center gap-2"><span className="text-muted-foreground">{dx.image}</span>
            <Segmented value={style.imageSize} onChange={(v) => setStyle({ imageSize: v })} options={[{ value: "s", label: dx.s }, { value: "m", label: dx.m }, { value: "l", label: dx.l }]} /></div>
          <div className="flex items-center gap-2"><span className="text-muted-foreground">{dx.text}</span>
            <Segmented value={style.textSize} onChange={(v) => setStyle({ textSize: v })} options={[{ value: "s", label: dx.s }, { value: "m", label: dx.m }, { value: "l", label: dx.l }]} /></div>
          <div className="flex items-center gap-2"><span className="text-muted-foreground">{dx.spacing}</span>
            <Segmented value={style.spacing} onChange={(v) => setStyle({ spacing: v })} options={[{ value: "compact", label: dx.compact }, { value: "normal", label: dx.normal }, { value: "airy", label: dx.airy }]} /></div>
          <div className="flex items-center gap-2"><span className="text-muted-foreground">{dx.theme}</span>
            <Segmented value={style.theme} onChange={(v) => setStyle({ theme: v })} options={[{ value: "orange", label: dx.orange }, { value: "classic", label: dx.classic }]} /></div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm" data-testid="cat-show">
          <span className="text-muted-foreground">{dx.show}</span>
          {([["image", dx.image_], ["name", dx.name], ["price", dx.price], ["unit", dx.unit], ["qty", px.qty], ["cost", px.cost], ["sku", px.sku], ["id", px.id], ["desc", cp.desc], ["price2", cp.p2], ["low", cp.lowBadge]] as const).map(([k, label]) => (
            <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" data-testid={`cat-show-${k}`} checked={style.show[k] ?? false} onChange={(e) => setStyle({ show: { ...style.show, [k]: e.target.checked } })} />{label}</label>
          ))}
          <span className="inline-flex items-center gap-2 flex-wrap" data-testid="cat-presets"><span className="text-muted-foreground">{px.preset}</span>
            <Button type="button" size="sm" variant="secondary" data-testid="cat-preset-customer" onClick={() => setStyle({ show: { image: true, name: true, price: true, unit: true, qty: false, cost: false, sku: false, id: false } })}>{px.pCustomer}</Button>
            <Button type="button" size="sm" variant="secondary" data-testid="cat-preset-min" onClick={() => setStyle({ show: { image: true, name: true, price: false, unit: false, qty: false, cost: false, sku: false, id: false } })}>{px.pMin}</Button>
            <Button type="button" size="sm" variant="secondary" data-testid="cat-preset-internal" onClick={() => setStyle({ show: { image: true, name: true, price: true, unit: true, qty: true, cost: true, sku: true, id: true } })}>{px.pInternal}</Button></span>
          {style.show.price2 && (
            <span className="basis-full inline-flex flex-wrap items-center gap-2 rounded-lg border border-border px-2 py-1.5" data-testid="cat-p2">
              <span className="text-muted-foreground">{cp.p2pct}</span>
              <input data-testid="cat-p2-pct" type="number" step="0.5" min={-90} max={500} className="h-8 w-20 rounded-md border border-input bg-background px-2" value={style.p2Pct ?? 10} onChange={(e) => setStyle({ p2Pct: Number(e.target.value) })} />
              <span className="text-muted-foreground">{cp.p2style}</span>
              <select data-testid="cat-p2-style" className="h-8 rounded-md border border-input bg-background px-2" value={style.p2Style || "stacked"} onChange={(e) => setStyle({ p2Style: e.target.value as "stacked" })}>
                {(["stacked", "inline", "badge", "strike"] as const).map((k) => <option key={k} value={k}>{cp[("p2" + k) as "p2stacked"]}</option>)}
              </select>
              <input data-testid="cat-p2-label" maxLength={200} placeholder={cp.p2label} className="h-8 w-40 rounded-md border border-input bg-background px-2" value={style.p2Label || ""} onChange={(e) => setStyle({ p2Label: e.target.value })} />
            </span>
          )}
          <label className="inline-flex items-center gap-1.5 cursor-pointer basis-full"><input type="checkbox" data-testid="cat-merge-tail" checked={style.mergeTail !== false} onChange={(e) => setStyle({ mergeTail: e.target.checked })} />{cp.mergeTail}</label>
          {style.show.cost && <span className="basis-full text-xs text-destructive" data-testid="cat-cost-warn">{px.costWarn}</span>}
          <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" data-testid="cat-cover" checked={style.cover} onChange={(e) => setStyle({ cover: e.target.checked })} />{dx.cover}</label>
        </div>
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
        <p className="text-xs text-muted-foreground mb-2" data-testid="cat-dnd-hint">{dx.dndHint}</p>
        {hiddenItems.length > 0 && (
          <div className="glass-card rounded-xl p-3 mb-3 flex flex-wrap items-center gap-2 text-sm" data-testid="cat-hidden">
            <span className="text-muted-foreground">{dx.hidden} ({hiddenItems.length})</span>
            {hiddenItems.slice(0, 60).map((h) => (
              <button key={h.id} type="button" data-testid="cat-show-hidden" onClick={() => onShow(h.id)} title={h.section}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-xs hover:bg-muted"><Eye className="w-3 h-3" />{h.name}</button>
            ))}
            <button type="button" className="text-primary text-xs hover:underline" onClick={() => setLayout({ ...layout, excluded: [] })}>{dx.showAll}</button>
          </div>
        )}
        {pages.length ? (
          <div className="rounded-2xl bg-muted/50 p-4 sm:p-6"><PagePreview hints={{ pick: (n) => cp.pickHint.replace("{n}", n), cancel: cp.pickCancel, done: "" }} pages={previewPages} lang={docLang} geo={geo} theme={style.theme} onMoveProduct={onMoveProduct} onMoveSection={onMoveSection} onHide={onHide} /></div>
        ) : (
          <div className="glass-card rounded-2xl p-10 text-center text-muted-foreground" data-testid="cat-empty">
            {mode === "pick" && !picked.length ? t("pickAtLeast") : t("empty")}
          </div>
        )}
      </div>
    </div>
  );
}
