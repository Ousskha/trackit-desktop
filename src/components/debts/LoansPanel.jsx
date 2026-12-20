import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { Landmark, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { loanTotals } from "@/lib/loans";
import { fmtMoney } from "@/lib/format";
import { useDebounced } from "@/hooks/use-debounced";
import { Button } from "@/components/ui/button";
import SearchBar from "@/components/SearchBar";
import StatCard from "@/components/ui/stat-card";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
} from "@/components/ui/date-range-filter";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";
import LoanDialog from "./LoanDialog";
import LoanRow from "./LoanRow";

/** Loans tab: borrowed money, repayments and the outstanding balance. */
export default function LoansPanel() {
  const { t } = useT(dict);
  const loans = useLiveQuery(() => db.loans.orderBy("date").reverse().toArray()) || [];
  const repayments = useLiveQuery(() => db.loanRepayments.toArray()) || [];

  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q, 250);
  const [range, setRange] = useState(emptyRange());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const bounds = useMemo(() => rangeBounds(range), [range]);
  const totals = useMemo(() => loanTotals(loans), [loans]);

  const byLoan = useMemo(() => {
    const map = new Map();
    repayments.forEach((r) => {
      const list = map.get(r.loanId) || [];
      list.push(r);
      map.set(r.loanId, list);
    });
    map.forEach((list) => list.sort((a, b) => b.date - a.date));
    return map;
  }, [repayments]);

  const list = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    return loans.filter((l) => {
      if (!inDateRange(l.date, bounds)) return false;
      if (!term) return true;
      return (
        l.lender.toLowerCase().includes(term) ||
        (l.reference || "").toLowerCase().includes(term) ||
        (l.note || "").toLowerCase().includes(term)
      );
    });
  }, [loans, debouncedQ, bounds.start, bounds.end]);

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (loan) => {
    setEditing(loan);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={t("borrowedTotal")} value={fmtMoney(totals.borrowed)} />
        <StatCard label={t("repaidTotal")} value={fmtMoney(totals.repaid)} />
        <StatCard label={t("loanOutstanding")} value={fmtMoney(totals.outstanding)} />
        <StatCard label={t("activeLoans")} value={totals.active} />
      </div>

      <p className="text-[11px] text-muted-foreground">{t("loanProfitHint")}</p>

      <div className="flex flex-wrap gap-2">
        <SearchBar
          value={q}
          onChange={setQ}
          placeholder={t("searchLoans")}
          className="flex-1 min-w-[160px]"
        />
        <DateRangeFilter value={range} onChange={setRange} className="shrink-0" />
        <Button variant="hero" className="shrink-0" onClick={openAdd}>
          <Plus className="w-4 h-4" /> {t("addLoan")}
        </Button>
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <Landmark className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="font-semibold mt-3">{t("noLoansTitle")}</p>
          <p className="text-xs text-muted-foreground mt-1">{t("noLoansSubtitle")}</p>
          <Button variant="hero" size="lg" className="mt-4" onClick={openAdd}>
            <Plus className="w-4 h-4" /> {t("addLoan")}
          </Button>
        </div>
      ) : (
        <div className="surface divide-y divide-border overflow-hidden">
          {list.map((loan) => (
            <LoanRow
              key={loan.id}
              loan={loan}
              repayments={byLoan.get(loan.id) || []}
              onEdit={openEdit}
            />
          ))}
        </div>
      )}

      <LoanDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} />
    </div>
  );
}