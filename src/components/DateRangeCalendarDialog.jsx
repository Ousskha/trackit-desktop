import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export default function DateRangeCalendarDialog({ open, onOpenChange, draft, selected, onSelect, formatDay, locale, lang, onReset, onCancel, onApply, t }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg overflow-hidden p-4 sm:p-6">
        <DialogHeader className="pe-6"><DialogTitle>{t("custom")}</DialogTitle></DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            {[["from", draft.from], ["to", draft.to]].map(([key, value]) => (
              <div key={key} className="rounded-lg border border-border bg-secondary/40 px-3 py-2">
                <p className="eyebrow">{t(key)}</p>
                <p className="num mt-1 text-xs font-semibold">{value ? formatDay(value) : "..."}</p>
              </div>
            ))}
          </div>
          <Calendar mode="range" dir={lang === "ar" ? "rtl" : "ltr"} locale={locale} numberOfMonths={1} selected={selected} onSelect={onSelect} defaultMonth={selected?.from} className="mx-auto w-fit p-0" />
        </div>
        <DialogFooter className="grid grid-cols-3 sm:grid">
          <Button variant="ghost" onClick={onReset}><RotateCcw className="h-4 w-4" />{t("all")}</Button>
          <Button variant="secondary" onClick={onCancel}>{t("cancel")}</Button>
          <Button variant="hero" onClick={onApply}>{t("apply")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}