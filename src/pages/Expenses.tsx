import { useLiveQuery } from "dexie-react-hooks";
import { confirmAction } from "@/lib/platform";
import { useEffect, useMemo, useRef, useState } from "react";
import { db, type Expense, type PaymentMethod, type ExpenseType, type Recurrence } from "@/lib/db";
import { fmtMoney, fmtDate } from "@/lib/format";
import { todayDateInput, toDateInput } from "@/lib/date-filters";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
  type DateRangeValue,
} from "@/components/ui/date-range-filter";
import { logActivity } from "@/lib/activity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/DateInput";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Receipt,
  Plus,
  X,
  Pencil,
  Trash2,
  TrendingDown,
  Landmark,
  ArrowRight,
} from "lucide-react";
import { useNavigate } from "@/lib/router";
import { useOpenParam } from "@/hooks/use-open-param";
import { toast } from "sonner";
import SearchBar from "@/components/SearchBar";
import { useT } from "@/hooks/use-t";
import { localeOf } from "@/lib/i18n";
import PageHeader from "@/components/ui/page-header";
import PageReportButton from "@/components/PageReportButton";
import StatCard from "@/components/ui/stat-card";
import dict from "@/locales/expenses";
import filtersDict from "@/locales/filters";
import FilterSheet, { FilterGroup } from "@/components/ui/filter-sheet";
import SortSelect from "@/components/ui/sort-select";
import { usePagination, useDebouncedValue } from "@/lib/performance";

type ExpenseSort = "newest" | "oldest" | "high" | "low";

const CATEGORY_KEYS = [
  "catFuel",
  "catRent",
  "catUtilities",
  "catSalaries",
  "catTransport",
  "catMaintenance",
  "catSupplies",
  "catMarketing",
  "catBankFees",
  "catTaxes",
  "catSubscriptions",
  "catOther",
] as const;

const TYPE_KEYS = ["typeFixed", "typeVariable", "typeCustom"] as const;

const RECURRENCE_KEYS = ["recurrenceOneTime", "recurrenceWeekly", "recurrenceMonthly", "recurrenceYearly"] as const;

export default function Expenses() {
  const { t, lang } = useT(dict);
  const nav = useNavigate();
  const allExpenses = useLiveQuery(() => db.expenses.orderBy("date").reverse().toArray());
  const loans = useLiveQuery(() => db.loans.toArray()) || [];
  const loanRepayments = useLiveQuery(() => db.loanRepayments.toArray()) || [];
  const loansReceived = loans.reduce((a, l) => a + l.amount, 0);
  const loansRepaid = loanRepayments.reduce((a, r) => a + r.amount, 0);
  const loansOutstanding = loans.reduce((a, l) => a + Math.max(0, l.amount - (l.paid || 0)), 0);
  const [range, setRange] = useState<DateRangeValue>(emptyRange());
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 100);
  const [typeFilter, setTypeFilter] = useState<"all" | "fixed" | "variable">("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState<"all" | PaymentMethod>("all");
  const [sort, setSort] = useState<ExpenseSort>("newest");
  const { t: tf } = useT(filtersDict);

  const [editing, setEditing] = useState<Expense | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const bounds = useMemo(() => rangeBounds(range), [range]);

  const categories = useMemo(
    () => Array.from(new Set((allExpenses || []).map((e) => e.category).filter(Boolean))).sort(),
    [allExpenses],
  );

  const filtered = useMemo(() => {
    if (!allExpenses) return [];
    let list = allExpenses.filter((e) => inDateRange(e.date, bounds));
    const tq = debouncedQ.trim().toLowerCase();
    if (tq) {
      list = list.filter(
        (e) =>
          e.description.toLowerCase().includes(tq) ||
          (e.note || "").toLowerCase().includes(tq) ||
          e.category.toLowerCase().includes(tq),
      );
    }
    if (typeFilter !== "all") {
      list = list.filter((e) => (e.expenseType || "variable") === typeFilter);
    }
    if (categoryFilter !== "all") list = list.filter((e) => e.category === categoryFilter);
    if (methodFilter !== "all") list = list.filter((e) => (e.paymentMethod || "cash") === methodFilter);
    if (sort === "oldest") return list.sort((a, b) => a.date - b.date);
    if (sort === "high") return list.sort((a, b) => b.amount - a.amount);
    if (sort === "low") return list.sort((a, b) => a.amount - b.amount);
    return list.sort((a, b) => b.date - a.date);
  }, [allExpenses, bounds.start, bounds.end, debouncedQ, typeFilter, categoryFilter, methodFilter, sort]);

  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev } = usePagination(filtered, 50);

  const totalAmount = useMemo(
    () => filtered.reduce((a, e) => a + e.amount, 0),
    [filtered],
  );

  // Deep link: ?open=<expense id> opens that expense directly.
  const { target: openTarget, done: openDone } = useOpenParam();
  useEffect(() => {
    if (!openTarget || !allExpenses) return;
    const ex = allExpenses.find((e) => e.id === Number(openTarget));
    if (ex) { setEditing(ex); setDialogOpen(true); }
    openDone();
  }, [openTarget, allExpenses]);

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setEditing(expense);
    setDialogOpen(true);
  };

  const handleDelete = async (expense: Expense) => {
    if (!(await confirmAction(t("confirmDelete")))) return;
    await db.expenses.delete(expense.id!);
    await logActivity("expense_delete", `${expense.description} — ${expense.amount}`);
    toast.success(t("deleted"));
  };

  const fixedTotal = filtered.filter((e) => (e.expenseType || "variable") === "fixed").reduce((a, e) => a + e.amount, 0);
  const variableTotal = totalAmount - fixedTotal;

  const typeLabel = (e: Expense) =>
    t(e.expenseType === "fixed" ? "typeFixed" : e.expenseType === "custom" ? "typeCustom" : "typeVariable");
  const recurrenceLabel = (e: Expense) =>
    e.recurrence === "weekly" ? t("recurrenceWeekly")
      : e.recurrence === "monthly" ? t("recurrenceMonthly")
      : e.recurrence === "yearly" ? t("recurrenceYearly")
      : t("recurrenceOneTime");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <PageReportButton kind="expenses" kinds={["expenses", "cash"]} />
            <Button variant="hero" size="lg" onClick={openAdd}>
              <Plus className="w-4 h-4" /> {t("addExpense")}
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label={t("totalExpenses")} value={fmtMoney(totalAmount)} />
        <StatCard label={t("fixedTotal")} value={fmtMoney(fixedTotal)} />
        <StatCard label={t("variableTotal")} value={fmtMoney(variableTotal)} />
        <StatCard label={t("items")} value={filtered.length} />
      </div>

      <div className="surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Landmark className="w-4 h-4 text-primary" />
          <p className="text-xs font-semibold">{t("financingTitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="text-muted-foreground">
            {t("loansReceived")}: <strong className="num text-foreground">{fmtMoney(loansReceived)}</strong>
          </span>
          <span className="text-muted-foreground">
            {t("loansRepaid")}: <strong className="num text-foreground">{fmtMoney(loansRepaid)}</strong>
          </span>
          <span className="text-muted-foreground">
            {t("loansOutstanding")}: <strong className="num text-foreground">{fmtMoney(loansOutstanding)}</strong>
          </span>
          <Button variant="ghost" size="sm" className="h-8" onClick={() => nav("/debts?tab=loans")}>
            {t("openLoans")} <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </Button>
        </div>
        <p className="w-full text-[10px] text-muted-foreground">{t("loansExcluded")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchBar value={q} onChange={setQ} placeholder={t("searchPlaceholder")} className="flex-1 min-w-[220px]" />
        <DateRangeFilter value={range} onChange={setRange} className="shrink-0" />
        <FilterSheet
          activeCount={(typeFilter !== "all" ? 1 : 0) + (categoryFilter !== "all" ? 1 : 0) + (methodFilter !== "all" ? 1 : 0) + (sort !== "newest" ? 1 : 0)}
          onClear={() => { setTypeFilter("all"); setCategoryFilter("all"); setMethodFilter("all"); setQ(""); setSort("newest"); }}
          className="h-11 shrink-0"
        >
          <FilterGroup label={tf("sortBy")}>
            <SortSelect value={sort} onChange={(v) => setSort(v as ExpenseSort)} options={[
              { value: "newest", label: tf("newest") },
              { value: "oldest", label: tf("oldest") },
              { value: "high", label: tf("amountHigh") },
              { value: "low", label: tf("amountLow") },
            ]} />
          </FilterGroup>
          <FilterGroup label={tf("typeLabel")}>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { v: "all", label: tf("allOption") },
                { v: "fixed", label: t("typeFixed") },
                { v: "variable", label: t("typeVariable") },
              ] as const).map((option) => (
                <button
                  key={option.v}
                  type="button"
                  onClick={() => setTypeFilter(option.v)}
                  className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                    typeFilter === option.v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </FilterGroup>
          <FilterGroup label={tf("categoryLabel")}>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className={`h-8 rounded-lg border px-3 text-[11px] font-medium transition-colors ${
                  categoryFilter === "all"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:border-primary/40"
                }`}
              >
                {tf("allOption")}
              </button>
              {categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setCategoryFilter(category)}
                  className={`h-8 rounded-lg border px-3 text-[11px] font-medium transition-colors ${
                    categoryFilter === category
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {category}
                </button>
              ))}
            </div>
          </FilterGroup>
          <FilterGroup label={tf("methodLabel")}>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { v: "all", label: tf("allOption") },
                { v: "cash", label: t("cash") },
                { v: "cheque", label: t("cheque") },
                { v: "transfer", label: t("transfer") },
              ] as const).map((option) => (
                <button
                  key={option.v}
                  type="button"
                  onClick={() => setMethodFilter(option.v)}
                  className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                    methodFilter === option.v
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

      {pageItems.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <Receipt className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="font-semibold mt-3">{t("noExpensesTitle")}</p>
          <p className="text-xs text-muted-foreground mt-1">{t("noExpensesSubtitle")}</p>
        </div>
      )}

      {pageItems.length > 0 && (
        <>
          <div className="hidden md:block vf-table-shell">
            <div className="overflow-x-auto">
              <table className="vf-table">
                <thead>
                  <tr>
                    <th>{t("description")}</th>
                    <th>{t("category")}</th>
                    <th>{t("type")}</th>
                    <th>{t("recurrence")}</th>
                    <th>{t("paymentMethod")}</th>
                    <th>{t("date")}</th>
                    <th className="text-end">{t("amount")}</th>
                    <th className="text-end">{t("actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <p className="font-medium text-[13px] max-w-[240px] truncate">{e.description}</p>
                        {e.note && <p className="text-[10px] text-muted-foreground max-w-[240px] truncate">{e.note}</p>}
                      </td>
                      <td>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-secondary whitespace-nowrap">
                          {e.category}
                        </span>
                      </td>
                      <td className="text-xs text-muted-foreground whitespace-nowrap">{typeLabel(e)}</td>
                      <td className="text-xs text-muted-foreground whitespace-nowrap">{recurrenceLabel(e)}</td>
                      <td className="text-xs text-muted-foreground whitespace-nowrap">
                        {e.paymentMethod === "cheque" ? t("cheque") : e.paymentMethod === "transfer" ? t("transfer") : t("cash")}
                      </td>
                      <td className="text-xs text-muted-foreground whitespace-nowrap">{fmtDate(e.date)}</td>
                      <td className="text-end num font-semibold whitespace-nowrap">{fmtMoney(e.amount)}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEdit(e)}
                            className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition"
                            title={t("edit")}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(e)}
                            className="p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition"
                            title={t("delete")}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="md:hidden space-y-2.5">
            {pageItems.map((e) => (
              <div key={e.id} className="surface p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{e.description}</p>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">{e.category}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground">{typeLabel(e)}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">{fmtDate(e.date)}</p>
                  </div>
                  <p className="num font-semibold shrink-0">{fmtMoney(e.amount)}</p>
                </div>
                <div className="flex justify-end gap-1 mt-2 pt-2 border-t border-border">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(e)}>
                    <Pencil className="w-3.5 h-3.5" /> {t("edit")}
                  </Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => handleDelete(e)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {filtered.length > 50 && (
        <div className="text-center">
          <Button variant="secondary" onClick={next} disabled={!hasNext}>
            {t("loadMore")} ({filtered.length - 50})
          </Button>
        </div>
      )}

      <ExpenseDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        t={t}
        lang={lang}
      />
    </div>
  );
}

/* ============================================================
   Expense Add/Edit Dialog
   ============================================================ */

function ExpenseDialog({
  open,
  onOpenChange,
  editing,
  t,
  lang,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: Expense | null;
  t: (key: string, vars?: Record<string, string | number>) => string;
  lang: string;
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(todayDateInput());
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");

  useEffect(() => {
    setPaymentMethod((localStorage.getItem("vf_payment_method") as PaymentMethod) || "cash");
  }, []);
  const [expenseType, setExpenseType] = useState<ExpenseType>("variable");
  const [recurrence, setRecurrence] = useState<Recurrence>("one-time");

  useEffect(() => {
    if (open) {
      if (editing) {
        setDescription(editing.description);
        setAmount(String(editing.amount));
        setCategory(editing.category);
        setDate(toDateInput(editing.date));
        setNote(editing.note || "");
        setPaymentMethod(editing.paymentMethod || "cash");
        setExpenseType(editing.expenseType || "variable");
        setRecurrence(editing.recurrence || "one-time");
      } else {
        setDescription("");
        setAmount("");
        setCategory(t("catOther"));
        setDate(todayDateInput());
        setNote("");
        setPaymentMethod((localStorage.getItem("vf_payment_method") as PaymentMethod) || "cash");
        setExpenseType("variable");
        setRecurrence("one-time");
      }
    }
  }, [open, editing, t]);

  useEffect(() => {
    localStorage.setItem("vf_payment_method", paymentMethod);
  }, [paymentMethod]);

  const saveLock = useRef(false);
  const save = async () => {
    if (saveLock.current) return;
    saveLock.current = true;
    try { await saveInner(); } finally { saveLock.current = false; }
  };
  const saveInner = async () => {
    const desc = description.trim();
    const amt = parseFloat(amount);
    if (!desc) {
      toast.error(t("description"));
      return;
    }
    if (!amt || amt <= 0) {
      toast.error(t("amount"));
      return;
    }
    const cat = category || t("catOther");
    const dateTs = !date || date === todayDateInput() ? Date.now() : new Date(`${date}T12:00:00`).getTime(); // local noon: never shifts to another day

    if (editing?.id) {
      await db.expenses.update(editing.id, {
        description: desc,
        amount: amt,
        category: cat,
        date: dateTs,
        note: note.trim() || undefined,
        paymentMethod,
        expenseType,
        recurrence,
      });
      await logActivity("expense_edit", `${desc} — ${amt}`);
    } else {
      await db.expenses.add({
        description: desc,
        amount: amt,
        category: cat,
        date: dateTs,
        note: note.trim() || undefined,
        paymentMethod,
        expenseType,
        recurrence,
      });
      await logActivity("expense_create", `${desc} — ${amt}`);
    }
    toast.success(t("saved"));
    onOpenChange(false);
  };

  const methods: { v: PaymentMethod; label: string }[] = [
    { v: "cash", label: t("cash") },
    { v: "cheque", label: t("cheque") },
    { v: "transfer", label: t("transfer") },
  ];

  const typeOptions: { v: ExpenseType; label: string }[] = [
    { v: "fixed", label: t("typeFixed") },
    { v: "variable", label: t("typeVariable") },
    { v: "custom", label: t("typeCustom") },
  ];

  const recurrenceOptions: { v: Recurrence; label: string }[] = [
    { v: "one-time", label: t("recurrenceOneTime") },
    { v: "weekly", label: t("recurrenceWeekly") },
    { v: "monthly", label: t("recurrenceMonthly") },
    { v: "yearly", label: t("recurrenceYearly") },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>{editing ? t("edit") : t("addExpense")}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 gap-3 overflow-y-auto sm:grid-cols-2">
          <div>
            <Label>{t("description")}</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("descriptionPlaceholder")}
              className="h-12"
            />
          </div>
          <div>
            <Label>{t("amount")}</Label>
            <Input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={t("amountPlaceholder")}
              className="h-12"
            />
          </div>
          <div>
            <Label>{t("category")}</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-12"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATEGORY_KEYS.map((k) => (
                  <SelectItem key={k} value={t(k)}>{t(k)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("expenseType")}</Label>
            <div className="grid grid-cols-3 gap-1.5 mt-1">
              {typeOptions.map((m) => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setExpenseType(m.v)}
                  className={`h-9 rounded-md border text-[11px] font-medium transition-colors ${
                    expenseType === m.v
                      ? "border-primary bg-secondary text-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label>{t("recurrence")}</Label>
            <Select value={recurrence} onValueChange={(v: Recurrence) => setRecurrence(v)}>
              <SelectTrigger className="h-12"><SelectValue /></SelectTrigger>
              <SelectContent>
                {recurrenceOptions.map((r) => (
                  <SelectItem key={r.v} value={r.v}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("date")}</Label>
            <DateInput
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-12"
            />
          </div>
          <div>
            <Label>{t("paymentMethod")}</Label>
            <div className="grid grid-cols-3 gap-1.5 mt-1">
              {methods.map((m) => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setPaymentMethod(m.v)}
                  className={`h-9 rounded-md border text-xs font-medium transition-colors ${
                    paymentMethod === m.v
                      ? "border-primary bg-secondary text-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label>{t("note")}</Label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("notePlaceholder")}
              className="h-12"
            />
          </div>
        </div>
        <DialogFooter>
          <div className="grid grid-cols-2 gap-2 w-full">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button variant="hero" onClick={save}>{t("save")}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
