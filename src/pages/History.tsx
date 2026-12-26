import { useLiveQuery } from "dexie-react-hooks";
import { memo, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "@/lib/router";
import { db, ensureSettings, type PaymentMethod, type Sale } from "@/lib/db";
import { fmtMoney } from "@/lib/format";
import { localeOf, type Lang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Ban, ChevronDown, Pencil, Plus, ShoppingCart, Truck, X } from "lucide-react";
import {
  printSaleDoc,
  saleDocPayload,
  saleWhatsAppText,
  printPurchaseDoc,
  purchaseDocPayload,
  purchaseWhatsAppText,
  type DocType,
  type PurchaseInvoiceData,
} from "@/lib/invoice";
import { openPdfShare } from "@/lib/pdf-share";
import SearchBar from "@/components/SearchBar";
import DocActions, { type ShareMode } from "@/components/DocActions";
import { openWhatsApp as openWhatsAppChat } from "@/lib/doc-pdf";
import PageHeader from "@/components/ui/page-header";
import PageReportButton from "@/components/PageReportButton";
import StatCard from "@/components/ui/stat-card";
import Segmented from "@/components/ui/segmented";
import EmptyState from "@/components/ui/empty-state";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
  type DateRangeValue,
} from "@/components/ui/date-range-filter";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/history";
import voidDict from "@/locales/invoice-void";
import VoidInvoiceDialog, { type VoidTarget } from "@/components/VoidInvoiceDialog";
import type { VoidInfo } from "@/lib/db";
import filtersDict from "@/locales/filters";
import FilterSheet, { FilterGroup } from "@/components/ui/filter-sheet";
import SortSelect from "@/components/ui/sort-select";
import SearchableSelect from "@/components/SearchableSelect";
import { usePagination, useDebouncedValue } from "@/lib/performance";

type Tab = "sales" | "purchases";
type PayStatus = "all" | "paid" | "partial" | "unpaid";
type SortKey = "newest" | "oldest" | "high" | "low" | "remainingHigh";

const statusOf = (total: number, paid: number): PayStatus =>
  total - paid <= 0.001 ? "paid" : paid > 0.001 ? "partial" : "unpaid";

type PurchaseGroup = {
  groupKey: string;
  id: number | string;
  invoiceNumber?: string;
  date: number;
  supplierId?: number;
  supplierName: string;
  total: number;
  paid: number;
  note?: string;
  discount?: number;
  paymentMethod?: PaymentMethod;
  rowIds: number[];
  voided?: VoidInfo;
  voidedTotal?: number;
  items: { productId: number; productName: string; quantity: number; unitPrice: number; lineTotal: number }[];
};

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "cash",
  cheque: "cheque",
  transfer: "transfer",
};

/** Memoized sale history row - only re-renders when its own props change. */
const SaleHistoryRow = memo(function SaleHistoryRow({ sale, autoOpen }: { sale: Sale; autoOpen?: boolean }) {
  const { t, lang } = useT(dict);
  const nav = useNavigate();
  const { t: tv } = useT(voidDict);
  const [voidT, setVoidT] = useState<VoidTarget | null>(null);
  const [open, setOpen] = useState(!!autoOpen);
  const v = sale.voided;
  const shownItems = v ? ((v.original.items as Sale["items"]) || []) : sale.items;
  const shownTotal = v ? Number(v.original.total || 0) : sale.total;

  const openDoc = async (docType: DocType) => {
    const s = await ensureSettings();
    printSaleDoc(sale, s, docType);
  };
  const openWhatsApp = async (mode: ShareMode = "pdf") => {
    const s = await ensureSettings();
    const message = saleWhatsAppText(sale, s, (s.language as Lang) || "ar");
    if (mode === "whatsapp-text") return openWhatsAppChat(message);
    openPdfShare({ payload: saleDocPayload(sale, s, "invoice"), message });
  };

  return (
    <div data-void={v ? "1" : undefined} className={v ? "opacity-70" : undefined}>
      <VoidInvoiceDialog target={voidT} onClose={() => setVoidT(null)} />
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="w-full flex items-center gap-3 px-4 py-3 text-start hover:bg-secondary/40 transition-colors"
      >
        <DateBlock date={sale.date} lang={lang} />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm truncate">{sale.customerName || t("cashCustomer")}</p>
          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
            {shownItems.map((i) => i.productName).join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-end space-y-1">
          <p className={`num font-semibold text-sm ${v ? "line-through" : ""}`}>{fmtMoney(shownTotal)}</p>
          <div className="flex items-center justify-end gap-1">
            {v ? <span className="rounded-full bg-destructive/15 text-destructive px-2 py-0.5 text-[10px] font-semibold" data-testid="void-badge">{tv("voidBadge")}</span> : <StatusPill total={sale.total} paid={sale.paid} />}
            {!v && <MethodTag method={sale.paymentMethod} />}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-3 ps-[68px] space-y-2">
          <ItemLines items={shownItems} />
          {v && <p className="text-[11px] text-destructive" data-testid="void-info">{tv("voidInfo", { date: new Date(v.at).toLocaleString(), by: v.byName || "?", reason: v.reason })}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <span className="text-[11px] text-muted-foreground">
              {t("paid")}: <strong className="num text-foreground">{fmtMoney(v ? Number(v.original.paid || 0) : sale.paid)}</strong>
              {sale.invoiceNumber ? ` · ${t("invoiceNo")} ${sale.invoiceNumber}` : ""}
            </span>
            <div className="flex items-center gap-1">
              {!v && (<>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title={t("edit")}
                onClick={() => nav(`/sales?edit=${sale.id}`)}
              >
                <Pencil className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title={tv("cancelInvoice")} aria-label={tv("cancelInvoice")} data-testid={`void-invoice-${sale.id}`} onClick={() => setVoidT({ kind: "sale", id: sale.id! })}>
                <Ban className="w-4 h-4" />
              </Button>
              <DocActions onOpen={openDoc} onWhatsApp={openWhatsApp} />
              </>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}, (prev, next) =>
  prev.sale.id === next.sale.id &&
  prev.sale.total === next.sale.total &&
  prev.sale.paid === next.sale.paid &&
  prev.sale.customerName === next.sale.customerName &&
  prev.sale.date === next.sale.date &&
  prev.sale.items === next.sale.items &&
  prev.sale.voided === next.sale.voided);

/** Memoized purchase history row. */
const PurchaseHistoryRow = memo(function PurchaseHistoryRow({ group, autoOpen }: { group: PurchaseGroup; autoOpen?: boolean }) {
  const { t, lang } = useT(dict);
  const nav = useNavigate();
  const { t: tv } = useT(voidDict);
  const [voidT, setVoidT] = useState<VoidTarget | null>(null);
  const [open, setOpen] = useState(!!autoOpen);
  const v = group.voided;

  const openDoc = async (docType: DocType) => {
    const s = await ensureSettings();
    printPurchaseDoc(
      {
        id: group.id,
        invoiceNumber: group.invoiceNumber,
        date: group.date,
        supplierName: group.supplierName,
        total: group.total,
        paid: group.paid,
        note: group.note,
        discount: group.discount,
        paymentMethod: group.paymentMethod,
        items: group.items,
      },
      s,
      docType,
    );
  };

  const openWhatsApp = async (mode: ShareMode = "pdf") => {
    const s = await ensureSettings();
    const data: PurchaseInvoiceData = {
      id: group.id,
      invoiceNumber: group.invoiceNumber,
      date: group.date,
      supplierName: group.supplierName,
      total: group.total,
      paid: group.paid,
      note: group.note,
      discount: group.discount,
      paymentMethod: group.paymentMethod,
      items: group.items,
    };
    const message = purchaseWhatsAppText(data, s, (s.language as Lang) || "ar");
    if (mode === "whatsapp-text") return openWhatsAppChat(message);
    openPdfShare({ payload: purchaseDocPayload(data, s, "invoice"), message });
  };

  return (
    <div data-void={v ? "1" : undefined} className={v ? "opacity-70" : undefined}>
      <VoidInvoiceDialog target={voidT} onClose={() => setVoidT(null)} />
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="w-full flex items-center gap-3 px-4 py-3 text-start hover:bg-secondary/40 transition-colors"
      >
        <DateBlock date={group.date} lang={lang} />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm truncate">{group.supplierName}</p>
          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
            {group.items.map((i) => i.productName).join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-end space-y-1">
          <p className={`num font-semibold text-sm ${v ? "line-through" : ""}`}>{fmtMoney(v ? group.voidedTotal || 0 : group.total)}</p>
          <div className="flex items-center justify-end gap-1">
            {v ? <span className="rounded-full bg-destructive/15 text-destructive px-2 py-0.5 text-[10px] font-semibold" data-testid="void-badge">{tv("voidBadge")}</span> : <StatusPill total={group.total} paid={group.paid} />}
            {!v && <MethodTag method={group.paymentMethod} />}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-3 ps-[68px] space-y-2">
          <ItemLines items={group.items} />
          {v && <p className="text-[11px] text-destructive" data-testid="void-info">{tv("voidInfo", { date: new Date(v.at).toLocaleString(), by: v.byName || "?", reason: v.reason })}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <span className="text-[11px] text-muted-foreground">
              {t("paid")}: <strong className="num text-foreground">{fmtMoney(group.paid)}</strong>
              {group.invoiceNumber ? ` · ${t("invoiceNo")} ${group.invoiceNumber}` : ""}
            </span>
            <div className="flex items-center gap-1">
              {!v && (<>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title={t("edit")}
                onClick={() => nav(`/purchases?edit=${group.id}`)}
              >
                <Pencil className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title={tv("cancelInvoice")} aria-label={tv("cancelInvoice")} data-testid={`void-invoice-${group.id}`} onClick={() => setVoidT({ kind: "purchase", ids: group.rowIds })}>
                <Ban className="w-4 h-4" />
              </Button>
              <DocActions onOpen={openDoc} onWhatsApp={openWhatsApp} />
              </>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}, (prev, next) =>
  prev.group.groupKey === next.group.groupKey &&
  prev.group.total === next.group.total &&
  prev.group.paid === next.group.paid &&
  prev.group.supplierName === next.group.supplierName &&
  prev.group.date === next.group.date &&
  prev.group.items === next.group.items &&
  prev.group.voided === next.group.voided);

function DateBlock({ date, lang }: { date: number; lang: Lang }) {
  const d = new Date(date);
  const day = d.toLocaleDateString(localeOf(lang), { day: "2-digit" });
  const month = d.toLocaleDateString(localeOf(lang), { month: "short" }).replace(".", "");
  return (
    <div className="w-11 shrink-0 text-center">
      <p className="num text-base font-semibold leading-none">{day}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground mt-1">{month}</p>
    </div>
  );
}

function StatusPill({ total, paid }: { total: number; paid: number }) {
  const { t } = useT(dict);
  const remaining = Math.max(0, total - paid);
  if (remaining <= 0.001) {
    return (
      <span className="inline-flex items-center rounded-full border border-success/40 px-2 py-0.5 text-[10px] font-medium text-success whitespace-nowrap">
        {t("paidBadge")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-destructive/40 px-2 py-0.5 text-[10px] font-medium text-destructive whitespace-nowrap">
      {remaining < total - 0.001 ? t("partBadge") : t("remaining")} {fmtMoney(remaining)}
    </span>
  );
}

function MethodTag({ method }: { method?: PaymentMethod }) {
  const { t } = useT(dict);
  return (
    <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground whitespace-nowrap">
      {t(METHOD_LABEL[method || "cash"])}
    </span>
  );
}

function ItemLines({
  items,
}: {
  items: { productName: string; quantity: number; lineTotal: number }[];
}) {
  return (
    <div className="space-y-1">
      {items.map((it, i) => (
        <div key={i} className="flex items-center justify-between gap-3 text-[11px]">
          <span className="truncate text-muted-foreground">
            {it.productName} × {it.quantity}
          </span>
          <span className="num whitespace-nowrap">{fmtMoney(it.lineTotal)}</span>
        </div>
      ))}
    </div>
  );
}

export default function History() {
  const nav = useNavigate();
  const { t, lang } = useT(dict);
  const { t: tf } = useT(filtersDict);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get("tab") === "purchases" ? "purchases" : "sales");
  // Deep link (?open=sale-12 / ?open=g1710…): show exactly that invoice, already opened.
  const focus = params.get("open");
  useEffect(() => {
    const tb = params.get("tab");
    if (tb === "purchases" || tb === "sales") setTab(tb);
  }, [params]);

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 100);
  const [range, setRange] = useState<DateRangeValue>(emptyRange());
  const [status, setStatus] = useState<PayStatus>("all");
  const [method, setMethod] = useState<"all" | PaymentMethod>("all");
  const [party, setParty] = useState("all");
  const [product, setProduct] = useState("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const sales = useLiveQuery(() => db.sales.orderBy("date").reverse().toArray()) || [];

  const purchaseGroups = useLiveQuery(async () => {
    const all = await db.purchases.orderBy("date").reverse().toArray();
    const productRows = await db.products.toArray();
    const supplierRows = await db.suppliers.toArray();
    const productById = new Map(productRows.map((x) => [x.id, x.name] as const));
    const supplierById = new Map(supplierRows.map((x) => [x.id, x.name] as const));
    const map = new Map<string, PurchaseGroup>();
    for (const p of all) {
      const key = p.groupId ? `g${p.groupId}` : `s${p.id}`;
      const productName = productById.get(p.productId) || "?";
      const supplierName = supplierById.get(p.supplierId) || t("supplierFallback");
      const o = p.voided?.original;
      const item = { productId: p.productId, productName, quantity: o ? Number(o.quantity || 0) : p.quantity, unitPrice: p.unitPrice, lineTotal: o ? Number(o.total || 0) + Number(o.discount || 0) : p.total + (p.discount || 0) };
      const existing = map.get(key);
      if (existing) {
        existing.total += p.total;
        existing.paid += p.paid;
        existing.discount = (existing.discount || 0) + (p.discount || 0);
        existing.items.push(item);
        existing.rowIds.push(p.id!);
        if (p.voided) existing.voidedTotal = (existing.voidedTotal || 0) + Number(p.voided.original.total || 0);
        if (!existing.invoiceNumber && p.invoiceNumber) existing.invoiceNumber = p.invoiceNumber;
        if (!existing.supplierId && p.supplierId) existing.supplierId = p.supplierId;
      } else {
        map.set(key, {
          groupKey: key,
          id: p.groupId ?? p.id!,
          invoiceNumber: p.invoiceNumber,
          date: p.date,
          supplierId: p.supplierId,
          supplierName,
          total: p.total,
          paid: p.paid,
          note: p.note,
          discount: p.discount || 0,
          paymentMethod: p.paymentMethod,
          rowIds: [p.id!],
          voided: p.voided,
          voidedTotal: p.voided ? Number(p.voided.original.total || 0) : undefined,
          items: [item],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.date - a.date);
  }) || [];

  const bounds = useMemo(() => rangeBounds(range), [range]);

  const matchesFilters = (total: number, paid: number, paymentMethod?: PaymentMethod) => {
    if (status !== "all" && statusOf(total, paid) !== status) return false;
    if (method !== "all" && (paymentMethod || "cash") !== method) return false;
    return true;
  };

  const applySort = <T extends { date: number; total: number; paid: number }>(rows: T[]) => {
    const copy = [...rows];
    if (sort === "oldest") copy.sort((a, b) => a.date - b.date);
    else if (sort === "high") copy.sort((a, b) => b.total - a.total);
    else if (sort === "low") copy.sort((a, b) => a.total - b.total);
    else if (sort === "remainingHigh") copy.sort((a, b) => (b.total - b.paid) - (a.total - a.paid));
    else copy.sort((a, b) => b.date - a.date);
    return copy;
  };

  const shownSales = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    const rows = sales.filter((s) => {
      if (!inDateRange(s.date, bounds)) return false;
      if (!matchesFilters(s.total, s.paid, s.paymentMethod)) return false;
      if (party !== "all" && (s.customerName || t("cashCustomer")) !== party) return false;
      if (product !== "all" && !s.items.some((i) => i.productName === product)) return false;
      if (!term) return true;
      return (
        (s.customerName || "").toLowerCase().includes(term) ||
        (s.invoiceNumber || "").toLowerCase().includes(term) ||
        s.items.some((i) => i.productName.toLowerCase().includes(term))
      );
    });
    return applySort(rows);
  }, [sales, debouncedQ, bounds.start, bounds.end, status, method, party, product, sort, t]);

  const shownPurchases = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    const rows = purchaseGroups.filter((g) => {
      if (!inDateRange(g.date, bounds)) return false;
      if (!matchesFilters(g.total, g.paid, g.paymentMethod)) return false;
      if (party !== "all" && g.supplierName !== party) return false;
      if (product !== "all" && !g.items.some((i) => i.productName === product)) return false;
      if (!term) return true;
      return (
        g.supplierName.toLowerCase().includes(term) ||
        (g.invoiceNumber || "").toLowerCase().includes(term) ||
        g.items.some((i) => i.productName.toLowerCase().includes(term))
      );
    });
    return applySort(rows);
  }, [purchaseGroups, debouncedQ, bounds.start, bounds.end, status, method, party, product, sort, t]);

  const partyOptions = useMemo(() => {
    const names =
      tab === "sales"
        ? sales.map((s) => s.customerName || t("cashCustomer"))
        : purchaseGroups.map((g) => g.supplierName);
    return Array.from(new Set(names.filter(Boolean))).sort((a, b) => a.localeCompare(b));
  }, [tab, sales, purchaseGroups, t]);

  const productOptions = useMemo(() => {
    const names =
      tab === "sales"
        ? sales.flatMap((s) => s.items.map((i) => i.productName))
        : purchaseGroups.flatMap((g) => g.items.map((i) => i.productName));
    return Array.from(new Set(names.filter(Boolean))).sort((a, b) => a.localeCompare(b));
  }, [tab, sales, purchaseGroups]);

  const activeCount =
    (status !== "all" ? 1 : 0) + (method !== "all" ? 1 : 0) + (party !== "all" ? 1 : 0) + (product !== "all" ? 1 : 0);
  const clearFilters = () => {
    setQ("");
    setStatus("all");
    setMethod("all");
    setParty("all");
    setProduct("all");
    setSort("newest");
  };

  const rows = focus
    ? tab === "sales"
      ? sales.filter((x) => `sale-${x.id}` === focus)
      : purchaseGroups.filter((g) => g.groupKey === focus)
    : tab === "sales"
      ? shownSales
      : shownPurchases;
  const clearFocus = () => nav(`/history?tab=${tab}`, { replace: true });
  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev } = usePagination(rows, 50);
  const total = pageItems.reduce((a, r) => a + r.total, 0);
  const paid = pageItems.reduce((a, r) => a + r.paid, 0);
  const remaining = pageItems.reduce((a, r) => a + Math.max(0, r.total - r.paid), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title={tab === "sales" ? t("title") : t("purchasesTitle")}
        subtitle={tab === "sales" ? t("subtitle") : t("purchasesSubtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <PageReportButton key={tab} kind={tab === "sales" ? "sales" : "purchases"} kinds={tab === "sales" ? ["sales", "performance", "returns", "cash"] : ["purchases", "returns", "cash"]} />
            <Button variant="hero" size="lg" onClick={() => nav(tab === "sales" ? "/sales" : "/purchases")}>
              <Plus className="w-4 h-4" /> {tab === "sales" ? t("newSale") : t("newPurchase")}
            </Button>
          </div>
        }
      />

      {focus && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-xs">
          <span>{rows.length ? (tab === "sales" ? t("salesTab") : t("purchasesTab")) : t(tab === "sales" ? "noSalesTitle" : "noPurchasesTitle")}</span>
          <Button variant="secondary" size="sm" onClick={clearFocus}>
            <X className="w-3.5 h-3.5" /> {tf("allOption")}
          </Button>
        </div>
      )}

      <Segmented
        value={tab}
        onChange={(v) => { if (focus) nav(`/history?tab=${v}`, { replace: true }); setTab(v as Tab); }}
        options={[
          { value: "sales", label: t("salesTab"), icon: ShoppingCart },
          { value: "purchases", label: t("purchasesTab"), icon: Truck },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchBar
          value={q}
          onChange={setQ}
          placeholder={tab === "sales" ? t("searchPlaceholder") : t("searchPurchasesPlaceholder")}
          className="flex-1 min-w-[240px]"
        />
        <DateRangeFilter value={range} onChange={setRange} className="shrink-0" />
        <FilterSheet activeCount={activeCount + (sort !== "newest" ? 1 : 0)} onClear={clearFilters} className="h-11 shrink-0">
          <FilterGroup label={tf("sortBy")}>
            <SortSelect value={sort} onChange={(v) => setSort(v as SortKey)} options={[
              { value: "newest", label: tf("newest") },
              { value: "oldest", label: tf("oldest") },
              { value: "high", label: tf("amountHigh") },
              { value: "low", label: tf("amountLow") },
              { value: "remainingHigh", label: tf("outstandingHigh") },
            ]} />
          </FilterGroup>
          <FilterGroup label={tf("statusLabel")}>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { v: "all", label: tf("allOption") },
                { v: "paid", label: tf("paid") },
                { v: "partial", label: tf("partial") },
                { v: "unpaid", label: tf("unpaid") },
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
                  onClick={() => setMethod(option.v)}
                  className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                    method === option.v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </FilterGroup>
          <FilterGroup label={tf("partyLabel")}>
            <SearchableSelect
              value={party === "all" ? "" : party}
              onChange={(v) => setParty(v || "all")}
              options={partyOptions.map((name) => ({ value: name, label: name }))}
              placeholder={tf("allOption")}
            />
          </FilterGroup>
          <FilterGroup label={tf("productLabel")}>
            <SearchableSelect
              value={product === "all" ? "" : product}
              onChange={(v) => setProduct(v || "all")}
              options={productOptions.map((name) => ({ value: name, label: name }))}
              placeholder={tf("allOption")}
            />
          </FilterGroup>
        </FilterSheet>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard label={t("total")} value={fmtMoney(total)} />
        <StatCard label={t("paid")} value={fmtMoney(paid)} />
        <StatCard label={t("remaining")} value={fmtMoney(remaining)} />
      </div>

      {pageItems.length === 0 ? (
        <EmptyState
          icon={tab === "sales" ? ShoppingCart : Truck}
          text={tab === "sales" ? t("noSalesTitle") : t("noPurchasesTitle")}
        />
      ) : (
        <>
          <p className="text-[11px] text-muted-foreground">{t("results", { count: pageItems.length })}</p>
          <div className="surface divide-y divide-border overflow-hidden">
            {tab === "sales"
              ? pageItems.map((s) => <SaleHistoryRow key={s.id} sale={s} autoOpen={!!focus} />)
              : pageItems.map((g) => <PurchaseHistoryRow key={g.groupKey} group={g} autoOpen={!!focus} />)}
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
    </div>
  );
}
