import { useState } from "react";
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

export default function ReportsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { lang, dir } = useLanguage();
  const t = TXT[lang];
  const [preset, setPreset] = useState<DateRangePreset>("thisMonth");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={dir} className="max-w-md">
        <DialogHeader><DialogTitle>{t.title}</DialogTitle></DialogHeader>
        <button type="button" disabled={busy} onClick={() => run("stock")} className="w-full text-start surface p-4 flex gap-3 items-start hover:bg-secondary/60 transition">
          <Boxes className="w-5 h-5 mt-0.5 shrink-0" />
          <span><b className="block">{t.stock}</b><span className="text-xs text-muted-foreground">{t.stockD}</span></span>
        </button>
        <div className="surface p-4 space-y-3">
          <div className="flex gap-3 items-start">
            <CalendarRange className="w-5 h-5 mt-0.5 shrink-0" />
            <span><b className="block">{t.period}</b><span className="text-xs text-muted-foreground">{t.periodD}</span></span>
          </div>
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
          {err && <p className="text-xs text-destructive">{err}</p>}
          <Button className="w-full" disabled={busy} onClick={() => run("period")}><FileText className="w-4 h-4" /> {t.go}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
