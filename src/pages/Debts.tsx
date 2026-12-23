import { useLiveQuery } from "dexie-react-hooks";
import { memo, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "@/lib/router";
import { db } from "@/lib/db";
import { fmtMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Wallet, FileText } from "lucide-react";
import { debtStatusOf, purchasesToDebts, saleToDebt, type Debt } from "@/lib/debts";
import DebtPaymentDialog from "@/components/debts/DebtPaymentDialog";
import DebtDetailsDialog from "@/components/debts/DebtDetailsDialog";
import { useOpenParam } from "@/hooks/use-open-param";
import SearchBar from "@/components/SearchBar";
import { useT } from "@/hooks/use-t";
import PageHeader from "@/components/ui/page-header";
import PageReportButton from "@/components/PageReportButton";
import StatCard from "@/components/ui/stat-card";
import Segmented from "@/components/ui/segmented";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
  type DateRangeValue,
} from "@/components/ui/date-range-filter";
import dict from "@/locales/debts";
import filtersDict from "@/locales/filters";
import FilterSheet, { FilterGroup } from "@/components/ui/filter-sheet";
import SortSelect from "@/components/ui/sort-select";
import LoansPanel from "@/components/debts/LoansPanel";
import { usePagination, useDebouncedValue } from "@/lib/performance";

type Tab = "customers" | "suppliers" | "loans";
type DebtStatus = "all" | "unpaid" | "partial" | "paid";
type DebtSort = "outstandingHigh" | "outstandingLow" | "originalHigh" | "newest" | "oldest";

/** Memoized debt row - only re-renders when its own props change. */
const DebtRow = memo(function DebtRow({ debt }: { debt: Debt }) {
  const { t } = useT(dict);
  const [open, setOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const isSale = debt.kind === "sale";
  const initial = (debt.name || "?").trim().charAt(0).toUpperCase();
  const status = debtStatusOf(debt.total, debt.paid);
  const statusLabel =
    status === "paid" ? t("statusPaid") : status === "partial" ? t("statusPartial") : t("statusUnpaid");
  const statusClass =
    status === "paid"
      ? "border-success/40 text-success"
      : status === "partial"
        ? "border-warning/40 text-warning"
        : "border-destructive/40 text-destructive";

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center font-semibold text-xs shrink-0">
        {initial}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-sm truncate">{debt.name}</p>
        <p className="text-[11px] text-muted-foreground truncate">
          {debt.ref} · {debt.info}
        </p>
      </div>
      <div className="text-end shrink-0">
        <p className={`num font-semibold text-sm ${debt.remaining > 0.001 ? "text-destructive" : "text-muted-foreground"}`}>
          {fmtMoney(debt.remaining)}
        </p>
        <p className="text-[10px] text-muted-foreground">
          {t("ofTotal")} {fmtMoney(debt.total)}
        </p>
      </div>
      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusClass}`}>
        {statusLabel}
      </span>
      <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setDetailsOpen(true)}>
        <FileText className="w-3.5 h-3.5" /> {t("viewInvoice")}
      </Button>
      <DebtDetailsDialog open={detailsOpen} onOpenChange={setDetailsOpen} debt={debt} />
      {debt.remaining > 0.001 ? (
        <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setOpen(true)}>
          <FileText className="w-3.5 h-3.5" /> {isSale ? t("collectShort") : t("payShort")}
        </Button>
      ) : null}
      <DebtPaymentDialog open={open} onOpenChange={setOpen} debt={debt} />
    </div>
  );
}, (prev, next) =>
  prev.debt.key === next.debt.key &&
  prev.debt.remaining === next.debt.remaining &&
  prev.debt.total === next.debt.total &&
  prev.debt.paid === next.debt.paid &&
  prev.debt.name === next.debt.name &&
  prev.debt.ref === next.debt.ref &&
  prev.debt.info === next.debt.info);

export default function Debts() {
  const nav = useNavigate();
  const { t } = useT(dict);
  const { t: tf } = useT(filtersDict);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(
    params.get("tab") === "suppliers"
      ? "suppliers"
      : params.get("tab") === "loans"
        ? "loans"
        : "customers",
  );
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 100);
  const [range, setRange] = useState<DateRangeValue>(emptyRange());
  const [status, setStatus] = useState<DebtStatus>("unpaid");
  const [sort, setSort] = useState<DebtSort>("outstandingHigh");

  const data = useLiveQuery(async () => {
    const [sales, purchases, suppliers] = await Promise.all([
      db.sales.toArray(),
      db.purchases.toArray(),
      db.suppliers.toArray(),
    ]);
    const supplierNames = new Map(suppliers.map((s) => [s.id, s.name] as const));
    const customerDebts = sales.map((s) => saleToDebt(s, t("customerFallback")));
    const supplierDebts = purchasesToDebts(
      purchases,
      (id) => supplierNames.get(id) || t("supplierFallback"),
    );
    return { customerDebts, supplierDebts };
  });

  // Deep link: ?open=pay-7 / sale-12 / g1710… opens that invoice's details (with its receipts).
  const { target, done } = useOpenParam();
  const [focusDebt, setFocusDebt] = useState<Debt | null>(null);
  useEffect(() => {
    if (!target || !data) return;
    let cancelled = false;
    (async () => {
      let found: Debt | undefined;
      if (target.startsWith("pay-")) {
        const pay = await db.payments.get(Number(target.slice(4)));
        if (pay?.refType === "sale") found = data.customerDebts.find((d) => d.ids[0] === pay.refId);
        else if (pay?.refType === "purchase") found = data.supplierDebts.find((d) => d.ids.includes(pay.refId));
      } else if (target.startsWith("sale-")) found = data.customerDebts.find((d) => d.key === target);
      else found = data.supplierDebts.find((d) => d.key === `purchase-${target}`);
      if (cancelled) return;
      if (found) setFocusDebt(found);
      done();
    })();
    return () => { cancelled = true; };
  }, [target, data]);

  const base =
    (tab === "customers" ? data?.customerDebts : tab === "suppliers" ? data?.supplierDebts : []) || [];

  const bounds = useMemo(() => rangeBounds(range), [range]);

  const list = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    const rows = base.filter((d) => {
      if (!inDateRange(d.date, bounds)) return false;
      const st = debtStatusOf(d.total, d.paid);
      if (status === "all") {
        if (st === "paid") return false;
      } else if (st !== status) return false;
      if (!term) return true;
      return (
        d.name.toLowerCase().includes(term) ||
        d.ref.toLowerCase().includes(term) ||
        d.info.toLowerCase().includes(term)
      );
    });
    switch (sort) {
      case "outstandingLow":
        return rows.sort((a, b) => a.remaining - b.remaining);
      case "originalHigh":
        return rows.sort((a, b) => b.total - a.total);
      case "newest":
        return rows.sort((a, b) => b.date - a.date);
      case "oldest":
        return rows.sort((a, b) => a.date - b.date);
      default:
        return rows.sort((a, b) => b.remaining - a.remaining);
    }
  }, [base, debouncedQ, bounds.start, bounds.end, status, sort]);

  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev } = usePagination(list, 50);

  const outstanding = pageItems.reduce((a, d) => a + d.remaining, 0);
  const billed = pageItems.reduce((a, d) => a + d.total, 0);
  const paid = pageItems.reduce((a, d) => a + d.paid, 0);

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} subtitle={t("subtitle")} action={<PageReportButton kind="debts" kinds={["debts", "statement"]} />} />
      <DebtDetailsDialog open={!!focusDebt} onOpenChange={(o: boolean) => !o && setFocusDebt(null)} debt={focusDebt} />

      <Segmented
        value={tab}
        onChange={(v) => setTab(v)}
        options={[
          { value: "customers", label: t("customersTab") },
          { value: "suppliers", label: t("suppliersTab") },
          { value: "loans", label: t("loansTab") },
        ]}
      />

      {tab === "loans" ? (
        <LoansPanel />
      ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard label={t("outstanding")} value={fmtMoney(outstanding)} />
          <StatCard label={t("totalBilled")} value={fmtMoney(billed)} />
          <StatCard label={t("paidTotal")} value={fmtMoney(paid)} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchBar value={q} onChange={setQ} placeholder={t("searchAccounts")} className="flex-1 min-w-[220px]" />
          <DateRangeFilter value={range} onChange={setRange} className="shrink-0" />
          <FilterSheet
            activeCount={(status !== "all" ? 1 : 0) + (sort !== "outstandingHigh" ? 1 : 0)}
            onClear={() => { setStatus("all"); setQ(""); setSort("outstandingHigh"); }}
            className="h-11 shrink-0"
          >
            <FilterGroup label={tf("sortBy")}>
              <SortSelect value={sort} onChange={(v) => setSort(v as DebtSort)} options={[
                { value: "outstandingHigh", label: tf("outstandingHigh") },
                { value: "outstandingLow", label: tf("outstandingLow") },
                { value: "originalHigh", label: tf("originalHigh") },
                { value: "newest", label: tf("newest") },
                { value: "oldest", label: tf("oldest") },
              ]} />
            </FilterGroup>
            <FilterGroup label={tf("statusLabel")}>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  { v: "all", label: tf("allOption") },
                  { v: "unpaid", label: tf("unpaid") },
                  { v: "partial", label: tf("partial") },
                  { v: "paid", label: tf("paid") },
                ] as const).map((option) => (
                  <button
                    key={option.v}
                    type="button"
                    onClick={() => setStatus(option.v)}
                    className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                      status === option.v
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </FilterGroup>
          </FilterSheet>
        </div>

        {pageItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center">
            <Wallet className="w-8 h-8 mx-auto text-muted-foreground/60" />
            <p className="font-semibold mt-3">{t("noDebtsTitle")}</p>
            <p className="text-xs text-muted-foreground mt-1">{t("noDebtsSubtitle")}</p>
            <Button variant="hero" size="lg" className="mt-4" onClick={() => nav("/sales")}>
              {t("newSaleAction")}
            </Button>
          </div>
        ) : (
          <>
            <div className="surface divide-y divide-border overflow-hidden">
              {pageItems.map((d) => (
                <DebtRow key={d.key} debt={d} />
              ))}
            </div>
            {totalPages > 1 && (
            <div className="flex justify-center gap-2 mt-4">
              <Button variant="secondary" size="sm" onClick={prev} disabled={!hasPrev}>
                ←
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {page + 1} of {totalPages}
              </span>
              <Button variant="secondary" size="sm" onClick={next} disabled={!hasNext}>
                →
              </Button>
            </div>
            )}
          </>
        )}
        </>
      )}
    </div>
  );
}
