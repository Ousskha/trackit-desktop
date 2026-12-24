import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { showFilteredReport, type ReportFilters, type ReportKind } from "@/lib/reports-filtered";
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
  ar: { sales: "المبيعات", purchases: "المشتريات", expenses: "المصاريف", debts: "الديون", profit: "الأرباح", parties: "الزبناء والموردون", statement: "كشف حساب", performance: "أداء المنتجات", cash: "الصندوق والمدفوعات", movements: "حركات المخزون", stockperf: "أداء المخزون", returns: "المرتجعات" },
  fr: { sales: "Ventes", purchases: "Achats", expenses: "Dépenses", debts: "Dettes", profit: "Bénéfices", parties: "Clients & fournisseurs", statement: "Relevé de compte", performance: "Performance produits", cash: "Caisse & paiements", movements: "Mouvements de stock", stockperf: "Performance du stock", returns: "Retours" },
  en: { sales: "Sales", purchases: "Purchases", expenses: "Expenses", debts: "Debts", profit: "Profit", parties: "Customers & suppliers", statement: "Statement", performance: "Product performance", cash: "Cash & payments", movements: "Stock movements", stockperf: "Stock performance", returns: "Returns" },
};
const FT: Record<string, Record<string, string>> = {
  ar: { head: "تقرير مفصّل بمرشحات", pickParty: "اختر زبوناً أو مورداً", all: "الكل", customer: "الزبون", supplier: "المورد", product: "المنتج", category: "الفئة", method: "طريقة الدفع", status: "الحالة", paid: "مدفوع", partial: "جزئي", unpaid: "غير مدفوع", cash: "نقداً", cheque: "شيك", transfer: "تحويل", go: "إنشاء التقرير المفصّل" },
  fr: { head: "Rapport détaillé avec filtres", all: "Tous", pickParty: "Choisissez un client ou un fournisseur", customer: "Client", supplier: "Fournisseur", product: "Produit", category: "Catégorie", method: "Mode de paiement", status: "Statut", paid: "Payé", partial: "Partiel", unpaid: "Impayé", cash: "Espèces", cheque: "Chèque", transfer: "Virement", go: "Générer le rapport détaillé" },
  en: { head: "Detailed report with filters", pickParty: "Select a customer or a supplier", all: "All", customer: "Customer", supplier: "Supplier", product: "Product", category: "Category", method: "Payment method", status: "Status", paid: "Paid", partial: "Partial", unpaid: "Unpaid", cash: "Cash", cheque: "Cheque", transfer: "Transfer", go: "Generate detailed report" },
};
const ALL = "__all__";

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
          {err && <p className="text-xs text-destructive">{err}</p>}
          <Button className="w-full" disabled={busy} onClick={runFiltered} data-testid="run-filtered"><FileText className="w-4 h-4" /> {ft.go}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
