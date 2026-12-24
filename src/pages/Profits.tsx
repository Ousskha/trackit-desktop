import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db } from "@/lib/db";
import { returnsImpact } from "@/lib/finance";
import { fmtMoney, fmtDate } from "@/lib/format";
import { dateRangePreset } from "@/lib/date-filters";
import { useT } from "@/hooks/use-t";
import { useNavigate } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { Landmark, FileText } from "lucide-react";
import ReportsDialog from "@/components/ReportsDialog";
import PageHeader from "@/components/ui/page-header";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
  type DateRangeValue,
} from "@/components/ui/date-range-filter";
import dict from "@/locales/profits";

export default function Profits() {
  const { t } = useT(dict);
  const nav = useNavigate();
  const [reportsOpen, setReportsOpen] = useState(false);
  const [range, setRange] = useState<DateRangeValue>(() => dateRangePreset("thisMonth"));

  const bounds = useMemo(() => rangeBounds(range), [range]);
  // Only the selected period is read (date index) instead of the whole history.
  const from = bounds.start ?? 0;
  const to = bounds.end ?? 8.64e15;
  const sales = useLiveQuery(() => db.sales.where("date").between(from, to, true, true).toArray(), [from, to]) || [];
  const expenses = useLiveQuery(() => db.expenses.where("date").between(from, to, true, true).toArray(), [from, to]) || [];
  const returns = useLiveQuery(() => returnsImpact(from, to), [from, to]) || { value: 0, profit: 0 };
  const loans = useLiveQuery(() => db.loans.toArray()) || [];
  const loanRepayments = useLiveQuery(() => db.loanRepayments.where("date").between(from, to, true, true).toArray(), [from, to]) || [];
  const inRange = (date: number) => inDateRange(date, bounds);

  const filteredSales = useMemo(
    () => sales.filter((s) => inRange(s.date)).sort((a, b) => b.date - a.date),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sales, bounds.start, bounds.end],
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, bounds.start, bounds.end],
  );

  const revenue = filteredSales.reduce((a, s) => a + s.total, 0);
  const grossProfitSales = filteredSales.reduce((a, s) => a + s.profit, 0);
  const returnsValue = returns.value;
  const netRevenue = revenue - returnsValue;
  const grossProfit = grossProfitSales - returns.profit; // after returns
  const cogs = netRevenue - grossProfit;
  const expenseTotal = filteredExpenses.reduce((a, e) => a + e.amount, 0);
  const netProfit = grossProfit - expenseTotal;
  const margin = netRevenue > 0 ? (netProfit / netRevenue) * 100 : 0;

  const loansReceived = loans.filter((l) => inRange(l.date)).reduce((a, l) => a + l.amount, 0);
  const loansRepaid = loanRepayments.filter((r) => inRange(r.date)).reduce((a, r) => a + r.amount, 0);
  const loansOutstanding = loans.reduce((a, l) => a + Math.max(0, l.amount - (l.paid || 0)), 0);

  const best = useMemo(() => {
    const map = new Map<number, { name: string; qty: number; revenue: number }>();
    filteredSales.forEach((s) => {
      s.items.forEach((i) => {
        const row = map.get(i.productId) || { name: i.productName, qty: 0, revenue: 0 };
        row.qty += i.quantity;
        row.revenue += i.lineTotal;
        map.set(i.productId, row);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.qty - a.qty).slice(0, 5);
  }, [filteredSales]);

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} subtitle={t("subtitle")} action={<Button variant="secondary" size="lg" onClick={() => setReportsOpen(true)}><FileText className="w-4 h-4" /> PDF</Button>} />
      <ReportsDialog open={reportsOpen} onOpenChange={setReportsOpen} initialKind="profit" />

      <div className="flex justify-end">
        <DateRangeFilter value={range} onChange={setRange} />
      </div>

      <div className="grid xl:grid-cols-2 gap-3 items-start">
        <section className="surface p-5">
          <p className="eyebrow">{t("netProfit")}</p>
          <p className={`num text-3xl font-semibold tracking-tight mt-2 ${netProfit < 0 ? "text-destructive" : ""}`}>
            {fmtMoney(netProfit)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {margin.toFixed(1)}% {t("ofRevenue")}
          </p>

          <div className="mt-4 pt-4 border-t border-border space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{t("salesRevenue")}</span>
              <span className="num" data-testid="pf-revenue">{fmtMoney(revenue)}</span>
            </div>
            {returnsValue > 0.001 && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">{t("returnsLabel")}</span>
                <span className="num" data-testid="pf-returns">- {fmtMoney(returnsValue)}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{t("cogs")}</span>
              <span className="num">- {fmtMoney(cogs)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{t("grossProfit")}</span>
              <span className="num" data-testid="pf-gross">{fmtMoney(grossProfit)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">{t("operatingExpenses")}</span>
              <span className="num" data-testid="pf-expenses">- {fmtMoney(expenseTotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-border font-semibold">
              <span>{t("netProfit")}</span>
              <span className="num" data-testid="pf-net">{fmtMoney(netProfit)}</span>
            </div>
          </div>
        </section>

        <section className="surface p-5">
          <p className="eyebrow">{t("bestProducts")}</p>
          {best.length === 0 ? (
            <p className="text-sm text-muted-foreground mt-4">{t("noData")}</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {best.map((b, i) => (
                <div key={b.name} className="flex items-center gap-2 text-sm">
                  <span className="text-xs text-muted-foreground w-4 shrink-0">{i + 1}.</span>
                  <span className="truncate flex-1">{b.name}</span>
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">{b.qty} {t("sold")}</span>
                  <span className="num font-medium whitespace-nowrap">{fmtMoney(b.revenue)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="surface p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="eyebrow">{t("financing")}</p>
            <p className="text-[11px] text-muted-foreground mt-1">{t("excludedFromProfit")}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => nav("/debts?tab=loans")}>
            <Landmark className="w-3.5 h-3.5" /> {t("manageLoans")}
          </Button>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-border p-3">
            <p className="text-[11px] text-muted-foreground">{t("loansReceived")}</p>
            <p className="num font-semibold mt-1">{fmtMoney(loansReceived)}</p>
          </div>
          <div className="rounded-xl border border-border p-3">
            <p className="text-[11px] text-muted-foreground">{t("loanRepayments")}</p>
            <p className="num font-semibold mt-1">{fmtMoney(loansRepaid)}</p>
          </div>
          <div className="rounded-xl border border-border p-3">
            <p className="text-[11px] text-muted-foreground">{t("outstandingLoans")}</p>
            <p className="num font-semibold mt-1">{fmtMoney(loansOutstanding)}</p>
          </div>
        </div>
      </section>

      <section className="surface overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border">
          <p className="eyebrow">{t("salesInPeriod")}</p>
          <span className="num text-xs text-muted-foreground">{filteredSales.length}</span>
        </div>
        {filteredSales.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">{t("noData")}</p>
        ) : (
          <div className="divide-y divide-border">
            {filteredSales.map((s) => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{s.customerName || t("customerFallback")}</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {s.invoiceNumber || `#${s.id}`} · {fmtDate(s.date)}
                  </p>
                </div>
                <div className="text-end shrink-0">
                  <p className="num text-sm font-semibold">{fmtMoney(s.total)}</p>
                  <p className="num text-[11px] text-muted-foreground">+{fmtMoney(s.profit)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
