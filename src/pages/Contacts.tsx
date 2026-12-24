import { useLiveQuery } from "dexie-react-hooks";
import { confirmAction } from "@/lib/platform";
import { memo, useEffect, useMemo, useState } from "react";
import { useOpenParam } from "@/hooks/use-open-param";
import { db, type Customer } from "@/lib/db";
import { fmtMoney, fmtDate } from "@/lib/format";
import { debtStatusOf, outstandingFirst, purchasesToDebts, saleToDebt, type Debt } from "@/lib/debts";
import DebtPaymentDialog from "@/components/debts/DebtPaymentDialog";
import DebtDetailsDialog from "@/components/debts/DebtDetailsDialog";
import debtsDict from "@/locales/debts";
import SearchBar from "@/components/SearchBar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Phone, Trash2, Users as UsersIcon, Edit, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { canDeleteCustomer, canDeleteSupplier } from "@/lib/integrity";
import { useT } from "@/hooks/use-t";
import PageHeader from "@/components/ui/page-header";
import PartyStatementButton from "@/components/PartyStatementButton";
import PageReportButton from "@/components/PageReportButton";
import EmptyState from "@/components/ui/empty-state";
import FilterSheet, { FilterGroup } from "@/components/ui/filter-sheet";
import ContactDialog from "@/components/ContactDialog";
import dict from "@/locales/contacts";
import filtersDict from "@/locales/filters";
import SortSelect from "@/components/ui/sort-select";
import { usePagination, useDebouncedValue } from "@/lib/performance";

type ContactSort = "nameAsc" | "nameDesc" | "recent" | "debtHigh" | "debtLow";

interface Props {
  type: "customer" | "supplier";
}

type ContactRow = Customer & {
  total: number;
  paid: number;
  debt: number;
  count: number;
  debts: Debt[];
};

type BalanceFilter = "all" | "with" | "without";

/** Memoized contact card - only re-renders when its own props change. */
const ContactCard = memo(function ContactCard({
  contact,
  type,
  onOpen,
}: {
  contact: ContactRow;
  type: "customer" | "supplier";
  onOpen: () => void;
}) {
  const { t } = useT(dict);
  const isCustomer = type === "customer";
  const [editOpen, setEditOpen] = useState(false);
  const initials = (contact.name || "?").trim().charAt(0).toUpperCase();

  const remove = async () => {
    if (!(await confirmAction(t("confirmDelete")))) return;
    const check = isCustomer ? await canDeleteCustomer(contact.id!) : await canDeleteSupplier(contact.id!);
    if (!check.ok) {
      toast.error(check.reason!);
      return;
    }
    if (isCustomer) await db.customers.delete(contact.id!);
    else await db.suppliers.delete(contact.id!);
    toast.success(t("deleted"));
  };

  return (
    <div className="surface p-3 flex flex-col gap-2 hover:border-primary/40 transition-colors min-w-0">
      <button type="button" onClick={onOpen} className="flex items-center gap-2.5 text-start min-w-0">
        <div className="relative w-10 h-10 rounded-full overflow-hidden bg-secondary flex items-center justify-center shrink-0">
          {contact.image ? (
            <img src={contact.image} alt={contact.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
          ) : (
            <span className="font-semibold text-sm text-foreground">{initials}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[13px] truncate leading-tight">{contact.name}</p>
          <p className="text-[11px] text-muted-foreground truncate mt-0.5" dir="ltr">
            {contact.phone || "—"}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
      </button>

      <div className="flex items-end justify-between gap-2 pt-2 border-t border-border">
        <div className="min-w-0">
          <p className="eyebrow">{isCustomer ? t("salesCount") : t("ordersCount")}</p>
          <p className="num text-[13px] font-semibold mt-0.5">{contact.count}</p>
        </div>
        <div className="min-w-0 text-end">
          <p className="eyebrow">{isCustomer ? t("balance") : t("owed")}</p>
          <p className={`num text-[13px] font-semibold mt-0.5 truncate ${contact.debt > 0.001 ? "text-destructive" : "text-muted-foreground"}`}>
            {fmtMoney(contact.debt)}
          </p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <PartyStatementButton type={type} id={contact.id!} />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditOpen(true)} title={t("editData")}>
            <Edit className="w-3.5 h-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={remove} title={t("confirmDelete")}>
            <Trash2 className="w-3.5 h-3.5 text-destructive" />
          </Button>
        </div>
      </div>

      <ContactDialog open={editOpen} onOpenChange={setEditOpen} type={type} contact={contact} />
    </div>
  );
}, (prev, next) =>
  prev.contact.id === next.contact.id &&
  prev.contact.name === next.contact.name &&
  prev.contact.phone === next.contact.phone &&
  prev.contact.image === next.contact.image &&
  prev.contact.debt === next.contact.debt &&
  prev.contact.count === next.contact.count &&
  prev.contact.total === next.contact.total);

export default function Contacts({ type }: Props) {
  const { t } = useT(dict);
  const isCustomer = type === "customer";
  const title = isCustomer ? t("customersTitle") : t("suppliersTitle");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 100);
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>("all");
  const [sort, setSort] = useState<ContactSort>("nameAsc");
  const { t: tf } = useT(filtersDict);
  const [profileId, setProfileId] = useState<number | null>(null);
  const [payDebt, setPayDebt] = useState<Debt | null>(null);
  const [detailDebt, setDetailDebt] = useState<Debt | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const { t: td } = useT(debtsDict);

  // Single query: load all contacts and all related transactions in parallel,
  // then join in memory instead of N+1 queries per contact.
  const data = useLiveQuery(async () => {
    const [list, allSales, allPurchases] = await Promise.all([
      isCustomer ? await db.customers.toArray() : await db.suppliers.toArray(),
      db.sales.toArray(),
      db.purchases.toArray(),
    ]);

    // Index sales/purchases by party ID for O(1) lookup
    const salesByCustomer = new Map<number, typeof allSales>();
    for (const s of allSales) {
      if (s.customerId) {
        const arr = salesByCustomer.get(s.customerId) || [];
        arr.push(s);
        salesByCustomer.set(s.customerId, arr);
      }
    }
    const purchasesBySupplier = new Map<number, typeof allPurchases>();
    for (const p of allPurchases) {
      if (p.supplierId) {
        const arr = purchasesBySupplier.get(p.supplierId) || [];
        arr.push(p);
        purchasesBySupplier.set(p.supplierId, arr);
      }
    }

    const results: ContactRow[] = list.map((c) => {
      if (isCustomer) {
        const mySales = salesByCustomer.get(c.id!) || [];
        const debts = mySales.map((s) => saleToDebt(s, c.name)).sort(outstandingFirst);
        const total = debts.reduce((a, d) => a + d.total, 0);
        const paid = debts.reduce((a, d) => a + d.paid, 0);
        return { ...c, total, paid, debt: Math.max(0, total - paid), count: debts.length, debts };
      }
      const myPurchases = purchasesBySupplier.get(c.id!) || [];
      const debts = purchasesToDebts(myPurchases, () => c.name).sort(outstandingFirst);
      const total = debts.reduce((a, d) => a + d.total, 0);
      const paid = debts.reduce((a, d) => a + d.paid, 0);
      return { ...c, total, paid, debt: Math.max(0, total - paid), count: debts.length, debts };
    });
    return results;
  }, [type]);

  const shown = useMemo(() => {
    const term = debouncedQuery.trim().toLowerCase();
    let list = data || [];
    if (term) list = list.filter((contact) => contact.name.toLowerCase().includes(term) || (contact.phone || "").includes(term));
    if (balanceFilter === "with") list = list.filter((c) => c.debt > 0.001);
    if (balanceFilter === "without") list = list.filter((c) => c.debt <= 0.001);
    const lastActivity = (c: ContactRow) => c.debts.reduce((a, d) => Math.max(a, d.date), 0);
    if (sort === "nameDesc") return list.sort((a, b) => b.name.localeCompare(a.name));
    if (sort === "recent") return list.sort((a, b) => lastActivity(b) - lastActivity(a));
    if (sort === "debtHigh") return list.sort((a, b) => b.debt - a.debt);
    if (sort === "debtLow") return list.sort((a, b) => a.debt - b.debt);
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [data, debouncedQuery, balanceFilter, sort]);

  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev } = usePagination(shown, 50);

  // Derived from live data so the profile's balances refresh after a payment.
  const profile = useMemo(() => (data || []).find((c) => c.id === profileId) || null, [data, profileId]);

  // Deep link: ?open=<contact id> opens that contact's profile directly.
  const { target: openTarget, done: openDone } = useOpenParam();
  useEffect(() => {
    if (!openTarget || !data) return;
    const id = Number(openTarget);
    if (data.some((c) => c.id === id)) setProfileId(id);
    openDone();
  }, [openTarget, data]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        subtitle={isCustomer ? t("customersSubtitle") : t("suppliersSubtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <PageReportButton key={String(isCustomer)} kind="statement" kinds={["statement", "parties"]} />
          <Button variant="hero" size="lg" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" /> {t("add")}
          </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchBar
          value={query}
          onChange={setQuery}
          placeholder={isCustomer ? t("searchCustomers") : t("searchSuppliers")}
          className="flex-1 min-w-[240px]"
        />
        <span className="num shrink-0 text-xs text-muted-foreground">{pageItems.length}</span>
        <FilterSheet
          activeCount={(balanceFilter !== "all" ? 1 : 0) + (sort !== "nameAsc" ? 1 : 0)}
          onClear={() => { setBalanceFilter("all"); setQuery(""); setSort("nameAsc"); }}
          className="h-11 shrink-0"
        >
          <FilterGroup label={tf("sortBy")}>
            <SortSelect value={sort} onChange={(v) => setSort(v as ContactSort)} options={[
              { value: "nameAsc", label: tf("nameAsc") },
              { value: "nameDesc", label: tf("nameDesc") },
              { value: "recent", label: tf("recentActivity") },
              { value: "debtHigh", label: tf("outstandingHigh") },
              { value: "debtLow", label: tf("outstandingLow") },
            ]} />
          </FilterGroup>
          <FilterGroup label={tf("balanceLabel")}>
            <div className="grid grid-cols-1 gap-1.5">
              {([
                { v: "all", label: t("filterAll") },
                { v: "with", label: t("filterWithDebt") },
                { v: "without", label: t("filterNoDebt") },
              ] as const).map((option) => (
                <button
                  key={option.v}
                  type="button"
                  onClick={() => setBalanceFilter(option.v)}
                  className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                    balanceFilter === option.v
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
        <EmptyState icon={UsersIcon} text={t("noContacts")} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {pageItems.map((c) => (
              <ContactCard key={c.id} contact={c} type={type} onOpen={() => setProfileId(c.id!)} />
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

      <ContactDialog open={createOpen} onOpenChange={setCreateOpen} type={type} />

      <Dialog open={!!profile} onOpenChange={(v) => !v && setProfileId(null)}>
        <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b border-border px-5 py-4 pe-10 text-start">
            <DialogTitle className="text-base">{profile?.name}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 space-y-2.5 overflow-y-auto px-5 py-4">
            {profile?.phone && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5" dir="ltr">
                <Phone className="w-3 h-3" /> {profile.phone}
              </p>
            )}
            {profile?.note && <p className="text-xs text-muted-foreground">{profile.note}</p>}
            {profile?.id && <div><PartyStatementButton type={type} id={profile.id} variant="full" /></div>}
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-border p-3">
              <div>
                <p className="eyebrow">{isCustomer ? t("salesCount") : t("ordersCount")}</p>
                <p className="num text-sm font-semibold mt-1">{profile?.count || 0}</p>
              </div>
              <div>
                <p className="eyebrow">{isCustomer ? t("lifetime") : t("purchased")}</p>
                <p className="num text-sm font-semibold mt-1">{fmtMoney(profile?.total || 0)}</p>
              </div>
              <div className="text-end">
                <p className="eyebrow">{isCustomer ? t("balance") : t("owed")}</p>
                <p className={`num text-sm font-semibold mt-1 ${(profile?.debt || 0) > 0.001 ? "text-destructive" : ""}`}>
                  {fmtMoney(profile?.debt || 0)}
                </p>
              </div>
            </div>

            {profile && profile.debts.length > 0 ? (
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {profile.debts.map((d) => {
                  const status = debtStatusOf(d.total, d.paid);
                  const label =
                    status === "paid"
                      ? td("statusPaid")
                      : status === "partial"
                        ? td("statusPartial")
                        : td("statusUnpaid");
                  const tone =
                    status === "paid"
                      ? "border-success/40 text-success"
                      : status === "partial"
                        ? "border-warning/40 text-warning"
                        : "border-destructive/40 text-destructive";
                  return (
                    <div key={d.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-medium">{d.ref}</p>
                        <p className="text-[10px] text-muted-foreground">{fmtDate(d.date)}</p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="num text-[11px] font-semibold">{fmtMoney(d.remaining)}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {td("ofTotal")} {fmtMoney(d.total)}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${tone}`}>
                        {label}
                      </span>
                      <Button variant="secondary" size="sm" className="h-8 shrink-0 px-2 text-xs" onClick={() => setDetailDebt(d)}>
                        {td("viewInvoice")}
                      </Button>
                      {d.remaining > 0.001 ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-7 shrink-0 px-2 text-[10px]"
                          onClick={() => setPayDebt(d)}
                        >
                          {isCustomer ? td("collectShort") : td("payShort")}
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-4 text-center text-xs text-muted-foreground">{t("noTransactions")}</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <DebtDetailsDialog open={!!detailDebt} onOpenChange={(open) => !open && setDetailDebt(null)} debt={detailDebt} />
      <DebtPaymentDialog
        open={!!payDebt}
        onOpenChange={(v) => !v && setPayDebt(null)}
        debt={payDebt}
      />
    </div>
  );
}
