import { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { showFilteredReport, SORTS, type ReportFilters, type ReportKind } from "@/lib/reports-filtered";
import type { SavedBusinessReport } from "@/lib/db";
import { useEffect } from "react";
import { db } from "@/lib/db";
import { FileText, Boxes, CalendarRange } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/LanguageProvider";
import { ensureSettings } from "@/lib/db";
import { dateRangeFromInputs, dateRangePreset, type DateRangePreset } from "@/lib/date-filters";
import { showPeriodReport, showStockReport } from "@/lib/reports";

const TXT = {
  ar: { title: "التقارير (PDF)", stock: "تقرير المخزون", stockD: "كل المنتجات: الكمية، سعر الشراء، الأسعار 1/2/3، الربح لكل منتج والربح العام", period: "تقرير الفترة", periodD: "المبيعات، المشتريات، الإضافات للمخزون، المصاريف والدفعات بالتفصيل", from: "من", to: "إلى", go: "إنشاء التقرير", bad: "تواريخ غير صحيحة", p: { thisWeek: "هذا الأسبوع", thisMonth: "هذا الشهر", lastMonth: "الشهر الماضي", last3months: "آخر 3 أشهر", thisYear: "هذه السنة", all: "الكل", custom: "فترة مخصصة" } },
  fr: { title: "Rapports (PDF)", stock: "Rapport de stock", stockD: "Tous les produits : quantité, prix d'achat, prix 1/2/3, profit par produit et profit global", period: "Rapport de période", periodD: "Ventes, achats, entrées en stock, dépenses et paiements en détail", from: "Du", to: "Au", go: "Générer le rapport", bad: "Dates invalides", p: { thisWeek: "Cette semaine", thisMonth: "Ce mois", lastMonth: "Mois dernier", last3months: "3 derniers mois", thisYear: "Cette année", all: "Tout", custom: "Personnalisée" } },
  en: { title: "Reports (PDF)", stock: "Stock report", stockD: "Every product: quantity, purchase price, prices 1/2/3, profit per product and overall profit", period: "Period report", periodD: "Sales, purchases, stock additions, expenses and payments in detail", from: "From", to: "To", go: "Generate report", bad: "Invalid dates", p: { thisWeek: "This week", thisMonth: "This month", lastMonth: "Last month", last3months: "Last 3 months", thisYear: "This year", all: "All", custom: "Custom" } },
};
const PRESETS: DateRangePreset[] = ["thisWeek", "thisMonth", "lastMonth", "last3months", "thisYear", "all", "custom"];

const KINDS: Record<string, Record<ReportKind, string>> = {
  ar: { payments: "الدفعات", valuation: "تقييم المخزون", sales: "المبيعات", purchases: "المشتريات", expenses: "المصاريف", debts: "الديون", profit: "الأرباح", parties: "الزبناء والموردون", statement: "كشف حساب", performance: "أداء المنتجات", cash: "الصندوق والمدفوعات", movements: "حركات المخزون", stockperf: "أداء المخزون", returns: "المرتجعات" },
  fr: { payments: "Paiements", valuation: "Valorisation du stock", sales: "Ventes", purchases: "Achats", expenses: "Dépenses", debts: "Dettes", profit: "Bénéfices", parties: "Clients & fournisseurs", statement: "Relevé de compte", performance: "Performance produits", cash: "Caisse & paiements", movements: "Mouvements de stock", stockperf: "Performance du stock", returns: "Retours" },
  en: { payments: "Payments", valuation: "Stock valuation", sales: "Sales", purchases: "Purchases", expenses: "Expenses", debts: "Debts", profit: "Profit", parties: "Customers & suppliers", statement: "Statement", performance: "Product performance", cash: "Cash & payments", movements: "Stock movements", stockperf: "Stock performance", returns: "Returns" },
};
const FT: Record<string, Record<string, string>> = {
  ar: { head: "تقرير مفصّل بمرشحات", pickParty: "اختر زبوناً أو مورداً", all: "الكل", customer: "الزبون", supplier: "المورد", product: "المنتج", category: "الفئة", method: "طريقة الدفع", status: "الحالة", paid: "مدفوع", partial: "جزئي", unpaid: "غير مدفوع", cash: "نقداً", cheque: "شيك", transfer: "تحويل", go: "إنشاء التقرير المفصّل" },
  fr: { head: "Rapport détaillé avec filtres", all: "Tous", pickParty: "Choisissez un client ou un fournisseur", customer: "Client", supplier: "Fournisseur", product: "Produit", category: "Catégorie", method: "Mode de paiement", status: "Statut", paid: "Payé", partial: "Partiel", unpaid: "Impayé", cash: "Espèces", cheque: "Chèque", transfer: "Virement", go: "Générer le rapport détaillé" },
  en: { head: "Detailed report with filters", pickParty: "Select a customer or a supplier", all: "All", customer: "Customer", supplier: "Supplier", product: "Product", category: "Category", method: "Payment method", status: "Status", paid: "Paid", partial: "Partial", unpaid: "Unpaid", cash: "Cash", cheque: "Cheque", transfer: "Transfer", go: "Generate detailed report" },
};
const ALL = "__all__";
const BX: Record<string, Record<string, string>> = {
  ar: { payments: "الدفعات", valuation: "تقييم المخزون", mode: "الوضع", summary: "ملخص", detailed: "مفصل", sort: "الترتيب", date: "حسب التاريخ", total: "حسب المبلغ", name: "حسب الاسم", remaining: "حسب المتبقي", oldest: "حسب الأقدم", invoices: "حسب عدد الفواتير", dir: "الاتجاه", in: "مقبوض", out: "مدفوع", invoice: "رقم الوثيقة", stock: "المخزون", low: "منخفض", outS: "نفد", photos: "طباعة صور المنتجات", saved: "إعدادات محفوظة", save: "حفظ الإعداد", del: "حذف", cname: "اسم الإعداد", none: "—" },
  fr: { payments: "Paiements", valuation: "Valorisation du stock", mode: "Mode", summary: "Résumé", detailed: "Détaillé", sort: "Tri", date: "Par date", total: "Par montant", name: "Par nom", remaining: "Par solde restant", oldest: "Par ancienneté", invoices: "Par nombre de factures", dir: "Sens", in: "Encaissements", out: "Décaissements", invoice: "N° de document", stock: "Stock", low: "Stock bas", outS: "Rupture", photos: "Imprimer les photos", saved: "Configurations enregistrées", save: "Enregistrer", del: "Supprimer", cname: "Nom de la configuration", none: "—" },
  en: { payments: "Payments", valuation: "Stock valuation", mode: "Mode", summary: "Summary", detailed: "Detailed", sort: "Sort", date: "By date", total: "By amount", name: "By name", remaining: "By remaining balance", oldest: "By oldest debt", invoices: "By number of invoices", dir: "Direction", in: "Received", out: "Paid", invoice: "Document no.", stock: "Stock", low: "Low stock", outS: "Out of stock", photos: "Print product photos", saved: "Saved configurations", save: "Save", del: "Delete", cname: "Configuration name", none: "—" },
};
const SUMMARY_KINDS: ReportKind[] = ["sales", "purchases", "expenses", "debts", "profit", "movements", "returns", "statement", "payments", "valuation"];

export default function ReportsDialog({ open, onOpenChange, initialKind, kinds, initialCustomerId, initialSupplierId, filteredOnly, lockParty }: {
  open: boolean; onOpenChange: (o: boolean) => void;
  /** Page context: opens with this report preselected. */
  initialKind?: ReportKind; kinds?: ReportKind[]; initialCustomerId?: number; initialSupplierId?: number; filteredOnly?: boolean; lockParty?: boolean;
}) {
  const { lang, dir } = useLanguage();
  const t = TXT[lang];
  const [preset, setPreset] = useState<DateRangePreset>("thisMonth");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState<ReportKind>(initialKind || "sales");
  const [fc, setFc] = useState(initialCustomerId ? String(initialCustomerId) : ALL), [fs, setFs] = useState(initialSupplierId ? String(initialSupplierId) : ALL), [fp, setFp] = useState(ALL), [fcat, setFcat] = useState(ALL), [fm, setFm] = useState(ALL), [fst, setFst] = useState(ALL);
  const bx = BX[lang] || BX.en;
  const [mode, setMode] = useState<"summary" | "detailed">("detailed"), [sort, setSort] = useState(""), [dirF, setDirF] = useState(ALL), [invF, setInvF] = useState(""), [stockF, setStockF] = useState(ALL), [photos, setPhotos] = useState(false);
  const [saved, setSaved] = useState<SavedBusinessReport[]>([]), [savedId, setSavedId] = useState(""), [cname, setCname] = useState("");
  const savedLoaded = useRef(false);
  useEffect(() => { if (open && !savedLoaded.current) { savedLoaded.current = true; ensureSettings().then((st) => setSaved(st.businessReports || [])).catch(() => {}); } }, [open]);
  const persistSaved = async (list: SavedBusinessReport[]) => { setSaved(list); const st = await ensureSettings(); if (st.id) await db.settings.update(st.id, { businessReports: list }); };
  const onSaveCfg = () => {
    const id = savedId && saved.some((x) => x.id === savedId) ? savedId : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const cfg: SavedBusinessReport = { id, name: cname.trim() || KINDS[lang]?.[kind] || kind, kind, preset, from, to, mode, sort, customer: fc, supplier: fs, product: fp, category: fcat, method: fm, status: fst, direction: dirF, invoice: invF, stock: stockF, photos };
    void persistSaved(saved.some((x) => x.id === id) ? saved.map((x) => (x.id === id ? cfg : x)) : [...saved, cfg]); setSavedId(id);
  };
  const onLoadCfg = (id: string) => {
    setSavedId(id); const c = saved.find((x) => x.id === id); if (!c) return;
    setCname(c.name); setKind(c.kind as ReportKind); setPreset(c.preset as DateRangePreset); setFrom(c.from); setTo(c.to); setMode(c.mode); setSort(c.sort); setFc(c.customer); setFs(c.supplier); setFp(c.product); setFcat(c.category); setFm(c.method); setFst(c.status); setDirF(c.direction); setInvF(c.invoice); setStockF(c.stock); setPhotos(c.photos);
  };
  const onDelCfg = () => { if (savedId) { void persistSaved(saved.filter((x) => x.id !== savedId)); setSavedId(""); setCname(""); } };
  const ft = FT[lang] || FT.en;
  const customers = useLiveQuery(() => (open ? db.customers.toArray() : []), [open]) || [];
  const suppliers = useLiveQuery(() => (open ? db.suppliers.toArray() : []), [open]) || [];
  const prods = useLiveQuery(() => (open ? db.products.toArray() : []), [open]) || [];
  const cats = useMemo(() => [...new Set(prods.map((p) => (p.category || "").trim()).filter(Boolean))].sort(), [prods]);

  const runFiltered = async () => {
    setErr("");
    const r = preset === "custom" ? dateRangeFromInputs(from, to) : dateRangeFromInputs(...Object.values(dateRangePreset(preset as any)) as [string, string]);
    if (!r) { setErr(t.bad); return; }
    const filters: ReportFilters = {
      start: r.start, end: r.end,
      customerId: fc === ALL ? undefined : Number(fc), supplierId: fs === ALL ? undefined : Number(fs), productId: fp === ALL ? undefined : Number(fp),
      category: fcat === ALL ? undefined : fcat, paymentMethod: fm === ALL ? "" : (fm as any), status: fst === ALL ? "all" : (fst as any),
      mode, sort: sort || undefined, direction: dirF === ALL ? "" : (dirF as any), invoice: invF.trim() || undefined, stock: stockF === ALL ? "all" : (stockF as any), photos,
    };
    if (kind === "statement" && fc === ALL && fs === ALL) { setErr(ft.pickParty); return; }
    setBusy(true);
    try { const s = await ensureSettings(); await showFilteredReport(s, lang, kind, filters); onOpenChange(false); } catch (e: any) { setErr(e?.message || String(e)); } finally { setBusy(false); }
  };
  const pick = (value: string, set: (v: string) => void, label: string, opts: { v: string; l: string }[]) => (
    <label className="text-xs space-y-1 block">{label}
      <Select value={value} onValueChange={set}>
        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value={ALL}>{ft.all}</SelectItem>{opts.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  );

  const run = async (kind: "stock" | "period") => {
    setErr("");
    setBusy(true);
    try {
      const s = await ensureSettings();
      if (kind === "stock") await showStockReport(s, lang);
      else {
        const r = preset === "custom" ? dateRangeFromInputs(from, to) : dateRangeFromInputs(...Object.values(dateRangePreset(preset as any)) as [string, string]);
        if (!r) { setErr(t.bad); return; }
        await showPeriodReport(s, lang, r.start, r.end);
      }
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  const dateControls = (
    <>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setPreset(p)}
                className={`px-3 h-8 rounded-full text-xs border transition ${preset === p ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-secondary"}`}>
                {t.p[p as keyof typeof t.p]}
              </button>
            ))}
          </div>
          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs">{t.from}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full h-9 rounded-md border bg-background px-2" /></label>
              <label className="text-xs">{t.to}<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full h-9 rounded-md border bg-background px-2" /></label>
            </div>
          )}
    </>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={dir} className="max-w-xl max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t.title}</DialogTitle></DialogHeader>
        {!filteredOnly && <button type="button" disabled={busy} onClick={() => run("stock")} className="w-full text-start surface p-4 flex gap-3 items-start hover:bg-secondary/60 transition">
          <Boxes className="w-5 h-5 mt-0.5 shrink-0" />
          <span><b className="block">{t.stock}</b><span className="text-xs text-muted-foreground">{t.stockD}</span></span>
        </button>}
        {!filteredOnly && <div className="surface p-4 space-y-3">
          <div className="flex gap-3 items-start">
            <CalendarRange className="w-5 h-5 mt-0.5 shrink-0" />
            <span><b className="block">{t.period}</b><span className="text-xs text-muted-foreground">{t.periodD}</span></span>
          </div>
          {dateControls}
          {err && <p className="text-xs text-destructive">{err}</p>}
          <Button className="w-full" disabled={busy} onClick={() => run("period")}><FileText className="w-4 h-4" /> {t.go}</Button>
        </div>}
        <div className="surface p-4 space-y-3 overflow-y-auto" data-testid="filtered-reports">
          <b className="block">{ft.head}</b>
          {filteredOnly && dateControls}
          <div className="flex flex-wrap gap-1.5">
            {((kinds || (Object.keys(KINDS.en) as ReportKind[])) as ReportKind[]).map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)}
                className={`px-3 h-8 rounded-full text-xs border transition ${kind === k ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-secondary"}`}>
                {(KINDS[lang] || KINDS.en)[k]}
              </button>
            ))}
          </div>
          {!lockParty && <div className="grid grid-cols-2 gap-2">
            {pick(fc, setFc, ft.customer, customers.map((c) => ({ v: String(c.id), l: c.name })))}
            {pick(fs, setFs, ft.supplier, suppliers.map((c) => ({ v: String(c.id), l: c.name })))}
            {pick(fp, setFp, ft.product, prods.slice(0, 500).map((c) => ({ v: String(c.id), l: c.name })))}
            {pick(fcat, setFcat, ft.category, cats.map((c) => ({ v: c, l: c })))}
            {pick(fm, setFm, ft.method, [{ v: "cash", l: ft.cash }, { v: "cheque", l: ft.cheque }, { v: "transfer", l: ft.transfer }])}
            {pick(fst, setFst, ft.status, [{ v: "paid", l: ft.paid }, { v: "partial", l: ft.partial }, { v: "unpaid", l: ft.unpaid }])}
          </div>}
          <div className="grid grid-cols-2 gap-2" data-testid="report-options">
            {SUMMARY_KINDS.includes(kind) && (
              <label className="text-xs space-y-1 block">{bx.mode}
                <select data-testid="rep-mode" className="h-9 w-full rounded-md border bg-background px-2" value={mode} onChange={(e) => setMode(e.target.value as "summary" | "detailed")}>
                  <option value="detailed">{bx.detailed}</option><option value="summary">{bx.summary}</option></select></label>
            )}
            {(SORTS[kind] || []).length > 0 && (
              <label className="text-xs space-y-1 block">{bx.sort}
                <select data-testid="rep-sort" className="h-9 w-full rounded-md border bg-background px-2" value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="">—</option>{SORTS[kind].map((k) => <option key={k} value={k}>{bx[k] || k}</option>)}</select></label>
            )}
            {kind === "payments" && (
              <>
                <label className="text-xs space-y-1 block">{bx.dir}
                  <select data-testid="rep-dir" className="h-9 w-full rounded-md border bg-background px-2" value={dirF} onChange={(e) => setDirF(e.target.value)}>
                    <option value={ALL}>{ft.all}</option><option value="in">{bx.in}</option><option value="out">{bx.out}</option></select></label>
                <label className="text-xs space-y-1 block">{bx.invoice}
                  <input data-testid="rep-invoice" maxLength={100} className="h-9 w-full rounded-md border bg-background px-2" value={invF} onChange={(e) => setInvF(e.target.value)} /></label>
              </>
            )}
            {kind === "valuation" && (
              <label className="text-xs space-y-1 block">{bx.stock}
                <select data-testid="rep-stock" className="h-9 w-full rounded-md border bg-background px-2" value={stockF} onChange={(e) => setStockF(e.target.value)}>
                  <option value={ALL}>{ft.all}</option><option value="low">{bx.low}</option><option value="out">{bx.outS}</option></select></label>
            )}
            {(kind === "valuation" || kind === "movements") && mode === "detailed" && (
              <label className="text-xs flex items-center gap-2 col-span-2"><input data-testid="rep-photos" type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} />{bx.photos}</label>
            )}
          </div>
          <div className="space-y-1.5 rounded-lg border p-2" data-testid="report-saved">
            <span className="text-xs font-medium">{bx.saved}</span>
            <select data-testid="rep-saved" className="h-9 w-full rounded-md border bg-background px-2 text-xs" value={savedId} onChange={(e) => onLoadCfg(e.target.value)}>
              <option value="">—</option>{saved.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <div className="flex gap-1.5">
              <input data-testid="rep-cname" maxLength={200} placeholder={bx.cname} className="h-9 flex-1 rounded-md border bg-background px-2 text-xs" value={cname} onChange={(e) => setCname(e.target.value)} />
              <Button type="button" variant="secondary" size="sm" data-testid="rep-save" onClick={onSaveCfg}>{bx.save}</Button>
              <Button type="button" variant="ghost" size="sm" data-testid="rep-del" onClick={onDelCfg}>{bx.del}</Button>
            </div>
          </div>
          {err && <p className="text-xs text-destructive">{err}</p>}
          <Button className="w-full" disabled={busy} onClick={runFiltered} data-testid="run-filtered"><FileText className="w-4 h-4" /> {ft.go}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
