import { fmtDate, fmtMoney } from "@/lib/format";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";

export default function DebtInvoiceSummary({ debt }) {
  const { t } = useT(dict);
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">{t("reference")}</dt><dd className="mt-1 break-words font-semibold">{debt.ref}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t("date")}</dt><dd className="mt-1">{fmtDate(debt.date)}</dd></div>
        <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("party")}</dt><dd className="mt-1 break-words">{debt.name}</dd></div>
      </dl>
      <dl className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-secondary/30 p-3 sm:grid-cols-3">
        {[["total", debt.total], ["paid", debt.paid], ["remaining", debt.remaining]].map(([key, value]) => (
          <div key={key}><dt className="text-xs text-muted-foreground">{t(key)}</dt><dd className="num mt-1 font-semibold">{fmtMoney(value)}</dd></div>
        ))}
      </dl>
    </div>
  );
}