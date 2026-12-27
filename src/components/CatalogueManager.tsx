import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, GripVertical, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isCustomKey, customKey, layoutSections, setSectionVisible, type CatalogueLayout, type CatalogueSourceProduct } from "@/lib/catalogue/model";
import { cn } from "@/lib/utils";
import { CX, CP } from "@/locales/catalogue-multi";
import { moveProductToPage, moveSectionToPage, pageOfProduct } from "@/lib/catalogue/pages";
import { FileText } from "lucide-react";

const TX = {
  ar: { title: "ترتيب الكتالوج", sections: "الأقسام", products: "المنتجات", add: "قسم جديد", name: "اسم القسم", reset: "العودة للترتيب التلقائي", first: "أول القسم", last: "آخر القسم", move: "نقل إلى قسم", include: "ضمن الكتالوج", uncategorized: "بدون فئة", saved: "الترتيب يُحفظ تلقائياً. الفئة الأصلية للمنتج لا تتغير.", hint: "اسحب الصفوف لإعادة الترتيب أو استعمل الأسهم.", none: "لا منتجات", del: "حذف القسم", empty: "قسم فارغ" },
  fr: { title: "Organiser le catalogue", sections: "Sections", products: "Produits", add: "Nouvelle section", name: "Nom de la section", reset: "Revenir à l'ordre automatique", first: "Début de section", last: "Fin de section", move: "Déplacer vers", include: "Dans le catalogue", uncategorized: "Sans catégorie", saved: "L'ordre est enregistré automatiquement. La catégorie d'origine du produit n'est pas modifiée.", hint: "Glissez les lignes pour réordonner, ou utilisez les flèches.", none: "Aucun produit", del: "Supprimer la section", empty: "Section vide" },
  en: { title: "Arrange catalogue", sections: "Sections", products: "Products", add: "New section", name: "Section name", reset: "Back to automatic order", first: "Section start", last: "Section end", move: "Move to section", include: "In catalogue", uncategorized: "Uncategorised", saved: "The order is saved automatically. The product's own category is never changed.", hint: "Drag rows to reorder, or use the arrows.", none: "No products", del: "Delete section", empty: "Empty section" },
};

const moveItem = <T,>(arr: T[], from: number, to: number): T[] => {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const a = [...arr]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a;
};

export default function CatalogueManager({
  open, onOpenChange, products, layout, onChange, lang, locale, includeUnpriced,
}: {
  open: boolean; onOpenChange: (v: boolean) => void;
  products: CatalogueSourceProduct[]; layout: CatalogueLayout; onChange: (l: CatalogueLayout) => void;
  lang: "ar" | "fr" | "en"; locale: string; includeUnpriced: boolean;
}) {
  const x = TX[lang] || TX.en;
  const cx = CX[lang] || CX.en;
  const cp = CP[lang] || CP.en;
  const [newGroup, setNewGroup] = useState("");
  const addGroup = () => { const n = newGroup.trim(); if (!n) return; onChange({ ...layout, groups: [...(layout.groups || []), { id: "g" + Date.now().toString(36), name: n }] }); setNewGroup(""); };
  const delGroup = (id: string) => onChange({ ...layout, groups: (layout.groups || []).filter((g) => g.id !== id), groupOf: Object.fromEntries(Object.entries(layout.groupOf || {}).filter(([, v]) => v !== id)) });
  const setGroupOf = (key: string, id: string) => { const g = { ...(layout.groupOf || {}) }; if (id) g[key] = id; else delete g[key]; onChange({ ...layout, groupOf: g }); };
  const setSecStyle = (key: string, patch: Record<string, string>) => {
    const cur = { ...(layout.sectionStyle?.[key] || {}), ...patch } as Record<string, string>;
    for (const k of Object.keys(cur)) if (!cur[k]) delete cur[k];
    const all = { ...(layout.sectionStyle || {}) }; if (Object.keys(cur).length) all[key] = cur; else delete all[key];
    onChange({ ...layout, sectionStyle: all });
  };
  const setNote = (id: number | string, v: string) => { const n = { ...(layout.notes || {}) }; if (v.trim()) n[String(id)] = v; else delete n[String(id)]; onChange({ ...layout, notes: n }); };
  const brk = new Set(layout.breakBefore || []);
  const toggleBreak = (key: string) => { const n = new Set(brk); n.has(key) ? n.delete(key) : n.add(key); onChange({ ...layout, breakBefore: [...n] }); };
  const sections = useMemo(() => layoutSections(products, layout, { includeUnpriced, locale }), [products, layout, includeUnpriced, locale]);
  const [sel, setSel] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const dragSec = useRef<number | null>(null);
  const dragItem = useRef<number | null>(null);
  const current = sections.find((s) => s.key === sel) || sections[0];
  const titleOf = (s: { key: string; title: string }) => s.title || x.uncategorized;

  const setOrder = (keys: string[]) => onChange({ ...layout, order: keys });
  const moveSection = (i: number, to: number) => setOrder(moveItem(sections.map((s) => s.key), i, to));
  const setProductOrder = (key: string, ids: (number | string)[]) => onChange({ ...layout, productOrder: { ...layout.productOrder, [key]: ids } });
  const moveProduct = (i: number, to: number) => current && setProductOrder(current.key, moveItem(current.items.map((p) => p.id), i, to));
  const toggleInclude = (id: number | string) => {
    const set = new Set((layout.excluded || []).map(String));
    set.has(String(id)) ? set.delete(String(id)) : set.add(String(id));
    onChange({ ...layout, excluded: [...set] });
  };
  const moveToSection = (id: number | string, key: string) => {
    const own = products.find((p) => String(p.id ?? p.name) === String(id));
    const placement = { ...layout.placement };
    if (own && (own.category || "").trim() === key) delete placement[String(id)]; else placement[String(id)] = key;
    // drop it from the old order list, append to the end of the new section
    const productOrder = { ...layout.productOrder };
    for (const k of Object.keys(productOrder)) productOrder[k] = productOrder[k].filter((v) => String(v) !== String(id));
    const target = sections.find((s) => s.key === key);
    productOrder[key] = [...(target?.items.map((p) => p.id).filter((v) => String(v) !== String(id)) || []), id];
    onChange({ ...layout, placement, productOrder });
  };
  const addSection = () => {
    const name = newName.trim();
    if (!name) return;
    const id = Date.now().toString(36);
    onChange({ ...layout, custom: [...(layout.custom || []), { id, name }], order: [...sections.map((s) => s.key), customKey(id)] });
    setNewName(""); setSel(customKey(id));
  };
  const deleteSection = (key: string) => {
    const id = key.slice(2);
    const placement = Object.fromEntries(Object.entries(layout.placement || {}).filter(([, v]) => v !== key));
    onChange({ ...layout, custom: (layout.custom || []).filter((c) => c.id !== id), order: (layout.order || []).filter((k) => k !== key), placement });
    setSel(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92dvh] overflow-hidden flex flex-col">
        <DialogHeader><DialogTitle>{x.title}</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">{x.hint} {x.saved}</p>
        <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[300px_1fr] overflow-hidden">
          {/* sections */}
          <div className="flex min-h-0 flex-col gap-2">
            <div className="flex items-center justify-between"><span className="eyebrow">{x.sections}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ style: layout.style })}><RotateCcw className="w-3.5 h-3.5" /> {x.reset}</Button></div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pe-1" data-testid="cat-sections">
              {sections.map((s, i) => (
                <div key={s.key} draggable
                  onDragStart={() => (dragSec.current = i)} onDragOver={(e) => e.preventDefault()}
                  onDrop={() => { if (dragSec.current !== null) moveSection(dragSec.current, i); dragSec.current = null; }}
                  onClick={() => setSel(s.key)}
                  className={cn("flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-sm cursor-pointer", current?.key === s.key ? "border-primary bg-primary/10" : "border-border hover:bg-secondary/60")}>
                  <GripVertical className="w-4 h-4 text-muted-foreground cursor-grab shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{titleOf(s)}{s.custom ? " ★" : ""}</span>
                  <span className="text-[11px] text-muted-foreground num">{s.items.filter((p) => !p.excluded).length}</span>
                  <button type="button" data-testid={`cat-break-${i}`} aria-pressed={brk.has(s.key)} title={cx.newPage} className={cn("p-0.5 rounded hover:bg-secondary", brk.has(s.key) && "bg-primary text-primary-foreground")} onClick={(e) => { e.stopPropagation(); toggleBreak(s.key); }}><FileText className="w-3.5 h-3.5" /></button>
                  <button type="button" aria-label="up" className="p-0.5 rounded hover:bg-secondary" onClick={(e) => { e.stopPropagation(); moveSection(i, i - 1); }}><ArrowUp className="w-3.5 h-3.5" /></button>
                  <button type="button" aria-label="down" className="p-0.5 rounded hover:bg-secondary" onClick={(e) => { e.stopPropagation(); moveSection(i, i + 1); }}><ArrowDown className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={x.name} onKeyDown={(e) => e.key === "Enter" && addSection()} />
              <Button variant="secondary" onClick={addSection} aria-label={x.add}><Plus className="w-4 h-4" /></Button>
            </div>
            <div className="rounded-lg border border-border p-2 space-y-1.5" data-testid="cat-groups">
              <span className="eyebrow">{cp.groups}</span>
              <div className="flex flex-wrap gap-1">{(layout.groups || []).map((g) => <span key={g.id} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs">{g.name}<button type="button" aria-label="x" className="text-destructive" onClick={() => delGroup(g.id)}>×</button></span>)}</div>
              <div className="flex gap-1.5"><Input maxLength={80} data-testid="cat-group-name" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder={cp.groupName} onKeyDown={(e) => e.key === "Enter" && addGroup()} /><Button variant="secondary" data-testid="cat-group-add" onClick={addGroup} aria-label={cp.groups}><Plus className="w-4 h-4" /></Button></div>
            </div>
          </div>
          {/* products of the selected section */}
          <div className="flex min-h-0 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow">{x.products} — {current ? titleOf(current) : ""}</span>
              <span className="flex gap-1">
                <Button variant="ghost" size="sm" data-testid="cat-select-all" onClick={() => current && onChange(setSectionVisible(products, layout, current.key, true, { includeUnpriced, locale }))}>{lang === "ar" ? "تحديد الكل" : lang === "fr" ? "Tout cocher" : "Select all"}</Button>
                <Button variant="ghost" size="sm" data-testid="cat-select-none" onClick={() => current && onChange(setSectionVisible(products, layout, current.key, false, { includeUnpriced, locale }))}>{lang === "ar" ? "إلغاء الكل" : lang === "fr" ? "Tout décocher" : "Select none"}</Button>
              </span>
              {current?.custom && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteSection(current.key)}><Trash2 className="w-3.5 h-3.5" /> {x.del}</Button>}
            </div>
            {current && (
              <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-2 text-xs" data-testid="cat-section-opts">
                <label className="space-y-0.5 block"><span className="text-muted-foreground">{cp.groupOf}</span>
                  <select data-testid="cat-group-of" className="h-8 rounded-md border border-input bg-background px-1.5" value={layout.groupOf?.[current.key] || ""} onChange={(e) => setGroupOf(current.key, e.target.value)}>
                    <option value="">{cp.noGroup}</option>{(layout.groups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select></label>
                {layout.pages && <label className="space-y-0.5 block"><span className="text-muted-foreground">{cp.secPage}</span>
                  <select data-testid="cat-section-page" className="h-8 rounded-md border border-input bg-background px-1.5" value="" onChange={(e) => e.target.value && onChange(moveSectionToPage(layout, current.items.filter((i) => !i.excluded), e.target.value))}>
                    <option value="">—</option>{layout.pages.map((pg) => <option key={pg.id} value={pg.id}>{pg.name}</option>)}
                  </select></label>}
                {([["border", cp.border, [["", cp.inherit], ["none", cp.none], ["thin", cp.thin], ["medium", cp.medium], ["thick", cp.thick]]], ["bg", cp.bg, [["", cp.inherit], ["soft", cp.soft], ["white", cp.white], ["none", cp.transparent]]], ["align", cp.align, [["", cp.inherit], ["start", cp.start], ["center", cp.center], ["end", cp.end]]], ["fit", cp.fit, [["", cp.inherit], ["contain", cp.contain], ["cover", cp.cover]]]] as [string, string, string[][]][]).map(([k, label, opts]) => (
                  <label key={k} className="space-y-0.5 block"><span className="text-muted-foreground">{cp.secStyle}: {label}</span>
                    <select data-testid={`cat-sec-${k}`} className="h-8 rounded-md border border-input bg-background px-1.5" value={(layout.sectionStyle?.[current.key] as Record<string, string> | undefined)?.[k] || ""} onChange={(e) => setSecStyle(current.key, { [k]: e.target.value })}>
                      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select></label>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pe-1" data-testid="cat-products">
              {!current || current.items.length === 0 ? <p className="text-sm text-muted-foreground py-6 text-center">{current?.custom ? x.empty : x.none}</p> :
                current.items.slice(0, 400).map((p, i) => (
                  <div key={String(p.id)} draggable
                    onDragStart={() => (dragItem.current = i)} onDragOver={(e) => e.preventDefault()}
                    onDrop={() => { if (dragItem.current !== null) moveProduct(dragItem.current, i); dragItem.current = null; }}
                    className={cn("flex flex-wrap items-center gap-1.5 rounded-lg border border-border px-2 py-1.5 text-sm", p.excluded && "opacity-50")}>
                    <GripVertical className="w-4 h-4 text-muted-foreground cursor-grab shrink-0" />
                    <label className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer" title={x.include}>
                      <input type="checkbox" checked={!p.excluded} onChange={() => toggleInclude(p.id)} />
                      <span className="truncate">{p.name}</span>
                    </label>
                    <button type="button" title={x.first} className="p-0.5 rounded hover:bg-secondary" onClick={() => moveProduct(i, 0)}><ChevronsUp className="w-3.5 h-3.5" /></button>
                    <button type="button" aria-label="up" className="p-0.5 rounded hover:bg-secondary" onClick={() => moveProduct(i, i - 1)}><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button type="button" aria-label="down" className="p-0.5 rounded hover:bg-secondary" onClick={() => moveProduct(i, i + 1)}><ArrowDown className="w-3.5 h-3.5" /></button>
                    <button type="button" title={x.last} className="p-0.5 rounded hover:bg-secondary" onClick={() => moveProduct(i, current.items.length - 1)}><ChevronsDown className="w-3.5 h-3.5" /></button>
                    <Select value="" onValueChange={(k) => moveToSection(p.id, k)}>
                      <SelectTrigger className="h-7 w-[120px] text-[11px]"><SelectValue placeholder={x.move} /></SelectTrigger>
                      <SelectContent>
                        {sections.filter((s) => s.key !== current.key).map((s) => <SelectItem key={s.key} value={s.key}>{titleOf(s)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {layout.pages && (
                      <select aria-label={cp.movePage} data-testid="cat-product-page" className="h-7 w-[110px] rounded-md border border-input bg-background px-1 text-[11px]" value={pageOfProduct(layout, p.id) || ""} onChange={(e) => e.target.value && onChange(moveProductToPage(layout, p.id, e.target.value))}>
                        <option value="">{cp.movePage}</option>{layout.pages.map((pg) => <option key={pg.id} value={pg.id}>{pg.name}</option>)}
                      </select>
                    )}
                    <Input className="h-7 w-full text-[11px]" maxLength={120} data-testid="cat-note" placeholder={cp.note} value={layout.notes?.[String(p.id)] || ""} onChange={(e) => setNote(p.id, e.target.value)} />
                  </div>
                ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
