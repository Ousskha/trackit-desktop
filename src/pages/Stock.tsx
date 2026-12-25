import { useLiveQuery } from "dexie-react-hooks";
import { useProducts, useSettings } from "@/lib/live-store";
import { memo, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "@/lib/router";
import { db, ensureSettings, lowStockLimit, type MovementType, type Product, type StockMovement } from "@/lib/db";
import { fmtMoney, fmtQty, fmtDate } from "@/lib/format";
import SearchBar from "@/components/SearchBar";
import { Boxes, FileText, History as HistoryIcon, Repeat } from "lucide-react";
import ReportsDialog from "@/components/ReportsDialog";
import CatalogImage from "@/components/CatalogImage";
import { useT } from "@/hooks/use-t";
import FilterChip from "@/components/ui/filter-chip";
import EmptyState from "@/components/ui/empty-state";
import PageHeader from "@/components/ui/page-header";
import StatCard from "@/components/ui/stat-card";
import Segmented from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
  type DateRangeValue,
} from "@/components/ui/date-range-filter";
import StockDocsTab from "@/components/StockDocs";
import { AddStockDialog, StockOperationDialog } from "@/components/StockDialogs";
import { movementDirection } from "@/lib/stock";
import dict from "@/locales/stock";
import filtersDict from "@/locales/filters";
import FilterSheet, { FilterGroup } from "@/components/ui/filter-sheet";
import SortSelect from "@/components/ui/sort-select";
import { usePagination, useDebouncedValue } from "@/lib/performance";

type Filter = "all" | "low" | "out";
type Tab = "levels" | "movements" | "documents";
type LossFilter = "all" | "expired" | "returns";
type MovementFilter = "all" | "in" | "out" | "adjust";
type MovementSort = "newest" | "oldest" | "qtyHigh" | "qtyLow";

const MOVEMENT_GROUPS: Record<Exclude<MovementFilter, "all">, MovementType[]> = {
  in: ["stock_in", "purchase", "customer_return", "inventory"],
  out: ["sale", "supplier_return", "damaged", "expired", "lost", "stock_out"],
  adjust: ["adjustment"],
};

const TYPE_KEY: Record<MovementType, string> = {
  stock_in: "stockInType",
  purchase: "purchaseType",
  sale: "saleType",
  customer_return: "customerReturnType",
  supplier_return: "supplierReturnType",
  damaged: "damagedType",
  expired: "expiredType",
  lost: "lostType",
  adjustment: "adjustmentType",
  inventory: "inventoryType",
  stock_out: "stockOutType",
};

/** Movements that count as a loss or a return. */
const LOSS_TYPES: MovementType[] = ["expired", "damaged", "customer_return", "supplier_return"];

const movementValue = (m: StockMovement) => Math.abs(m.quantity) * (m.unitCost || 0);

/** Memoized stock row - only re-renders when its own props change. */
const StockRow = memo(function StockRow({ product, limit }: { product: Product; limit: number }) {
  const { t } = useT(dict);
  const [expanded, setExpanded] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const out = product.stock <= 0;
  const low = !out && product.stock <= limit;

  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <div className="w-11 shrink-0">
          <CatalogImage src={product.image} alt={product.name} rounded="rounded-lg" iconSize="w-4 h-4" frame="aspect-square" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-[13px] truncate">{product.name}</p>
          {(out || low) && (
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium mt-1 ${
                out ? "border-destructive/40 text-destructive" : "border-warning/40 text-warning"
              }`}
            >
              {out ? t("out") : t("low")}
            </span>
          )}
        </div>

        <div className="text-end shrink-0">
          <p className={`num text-sm font-semibold ${out ? "text-destructive" : low ? "text-warning" : ""}`}>
            {fmtQty(product.stock)} {product.unit || t("unitDefault")}
          </p>
        </div>

        <button
          onClick={() => setExpanded((v) => !v)}
          className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground transition shrink-0"
          title={t("history")}
        >
          <HistoryIcon className="w-4 h-4" />
        </button>
        <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setAddOpen(true)}>
          {t("addStock")}
        </Button>
      </div>

      {expanded && (
        <div className="px-4 pb-3 ps-[68px]">
          <p className="eyebrow mb-2">{t("history")}</p>
          {product.id !== undefined && <ProductMovementList productId={product.id} />}
        </div>
      )}

      {/* mounted only while open: a closed dialog per row cost O(rows²) memory/time on big catalogs */}
      {addOpen && <AddStockDialog open={addOpen} onOpenChange={setAddOpen} productId={product.id} />}
    </div>
  );
}, (prev, next) =>
  prev.product.id === next.product.id &&
  prev.product.stock === next.product.stock &&
  prev.product.name === next.product.name &&
  prev.product.image === next.product.image &&
  prev.product.unit === next.product.unit &&
  prev.limit === next.limit);

function ProductMovementList({ productId }: { productId: number }) {
  const { t } = useT(dict);
  const rows = useLiveQuery(
    () => db.movements.where("productId").equals(productId).reverse().sortBy("date"),
    [productId],
  );
  if (!rows) return null;
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">{t("noMovements")}</p>;
  return (
    <div className="space-y-1">
      {rows.slice(0, 25).map((m) => (
        <div key={m.id} className="flex items-center justify-between gap-3 text-[11px] bg-secondary/40 border border-border rounded-lg px-3 py-1.5">
          <span className="text-muted-foreground whitespace-nowrap">{fmtDate(m.date)}</span>
          <span className="truncate">{t(TYPE_KEY[m.type])}{m.reference ? ` · ${m.reference}` : ""}</span>
          <span className="num whitespace-nowrap">{fmtQty(m.stockBefore)} → {fmtQty(m.stockAfter)}</span>
        </div>
      ))}
    </div>
  );
}

function LossRow({ movement }: { movement: StockMovement }) {
  const { t } = useT(dict);
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <span className="w-24 shrink-0 text-[11px] text-muted-foreground num">{fmtDate(movement.date)}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium truncate">{movement.productName}</p>
        <p className="text-[11px] text-muted-foreground truncate">
          {t(TYPE_KEY[movement.type])}
          {movement.reference ? ` · ${movement.reference}` : ""}
          {movement.partyName ? ` · ${movement.partyName}` : ""}
        </p>
      </div>
      <span className="num text-sm font-semibold text-destructive whitespace-nowrap">−{fmtQty(movement.quantity)}</span>
      <span className="num text-xs text-muted-foreground whitespace-nowrap w-20 text-end">
        {fmtMoney(movementValue(movement))}
      </span>
    </div>
  );
}

function MovementRow({ movement }: { movement: StockMovement }) {
  const { t } = useT(dict);
  const dir = movementDirection(movement.type);
  const sign = movement.stockAfter === movement.stockBefore ? "±" : dir > 0 ? "+" : "−";
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-2.5">
      <div className="w-full sm:w-24 shrink-0 text-[11px] text-muted-foreground num">
        {fmtDate(movement.date)}
        <span className="block text-[10px]">
          {new Date(movement.date).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium truncate">{movement.productName}</p>
        <p className="text-[11px] text-muted-foreground truncate">
          {t(TYPE_KEY[movement.type])}
          {movement.reference ? ` · ${movement.reference}` : ""}
          {movement.partyName ? ` · ${movement.partyName}` : ""}
          {movement.userName ? ` · ${movement.userName}` : ""}
        </p>
        {movement.note && <p className="text-[10px] text-muted-foreground truncate">{movement.note}</p>}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span className={`num text-sm font-semibold ${sign === "+" ? "text-success" : sign === "−" ? "text-destructive" : "text-muted-foreground"}`}>
          {sign}
          {fmtQty(movement.quantity)}
        </span>
        <span className="num text-[11px] text-muted-foreground whitespace-nowrap">
          {fmtQty(movement.stockBefore)} → {fmtQty(movement.stockAfter)}
        </span>
      </div>
    </div>
  );
}

export default function Stock({ embedded = false }: { embedded?: boolean }) {
  const nav = useNavigate();
  const { t } = useT(dict);
  const [urlParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(["movements", "documents"].includes(urlParams.get("tab") || "") ? (urlParams.get("tab") as Tab) : "levels");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 100);
  const [filter, setFilter] = useState<Filter>("all");
  const [lossFilter, setLossFilter] = useState<LossFilter>("all");
  const [lossView, setLossView] = useState(false);
  const settings = useSettings();

  const [addOpen, setAddOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);

  // movement filters
  const [mq, setMq] = useState(urlParams.get("q") || "");
  const debouncedMq = useDebouncedValue(mq, 100);
  const [range, setRange] = useState<DateRangeValue>(emptyRange());
  const [mType, setMType] = useState<MovementFilter>("all");
  const [mSort, setMSort] = useState<MovementSort>("newest");
  const { t: tf } = useT(filtersDict);

  const sharedProducts = useProducts();
  const data = useMemo(
    () => sharedProducts.map((p) => ({ ...p, stockValue: (p.lastPurchasePrice || 0) * p.stock })),
    [sharedProducts],
  );

  const bounds = useMemo(() => rangeBounds(range), [range]);
  // The movement ledger grows forever: read only the selected period, newest first, capped.
  const mFrom = bounds.start ?? 0;
  const mTo = bounds.end ?? 8.64e15;
  const movements =
    useLiveQuery(
      () => db.movements.where("date").between(mFrom, mTo, true, true).reverse().limit(3000).toArray(),
      [mFrom, mTo],
    ) || [];

  const all = data;
  const lowCount = all.filter((p) => p.stock > 0 && p.stock <= lowStockLimit(p, settings)).length;

  const filtered = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    return all
      .filter((p) => {
        if (term && !(p.name.toLowerCase().includes(term) || (p.category || "").toLowerCase().includes(term) || (p.barcode || "").includes(term)))
          return false;
        const limit = lowStockLimit(p, settings);
        if (filter === "low" && !(p.stock > 0 && p.stock <= limit)) return false;
        if (filter === "out" && p.stock > 0) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [all, debouncedQ, filter, settings]);

  const { pageItems: levelItems, page: levelPage, totalPages: levelPages, hasNext: levelHasNext, hasPrev: levelHasPrev, next: levelNext, prev: levelPrev } = usePagination(filtered, 50);

  const shownMovements = useMemo(() => {
    const term = debouncedMq.trim().toLowerCase();
    const rows = movements.filter((m) => {
      if (!inDateRange(m.date, bounds)) return false;
      if (mType !== "all" && !MOVEMENT_GROUPS[mType].includes(m.type)) return false;
      if (!term) return true;
      return (
        m.productName.toLowerCase().includes(term) ||
        (m.reference || "").toLowerCase().includes(term) ||
        (m.partyName || "").toLowerCase().includes(term) ||
        (m.userName || "").toLowerCase().includes(term)
      );
    });
    if (mSort === "oldest") return rows.sort((a, b) => a.date - b.date);
    if (mSort === "qtyHigh") return rows.sort((a, b) => Math.abs(b.quantity) - Math.abs(a.quantity));
    if (mSort === "qtyLow") return rows.sort((a, b) => Math.abs(a.quantity) - Math.abs(b.quantity));
    return rows.sort((a, b) => b.date - a.date);
  }, [movements, debouncedMq, bounds.start, bounds.end, mType, mSort]);

  const { pageItems: movementPageItems, page: movementPage, totalPages: movementTotalPages, hasNext: movementHasNext, hasPrev: movementHasPrev, next: movementNext, prev: movementPrev } = usePagination(shownMovements, 50);

  const totalValue = all.reduce((a, p) => a + p.stockValue, 0);

  const losses = useMemo(() => {
    const rows = movements.filter((m) => LOSS_TYPES.includes(m.type));
    const sum = (types: MovementType[]) =>
      rows.filter((m) => types.includes(m.type)).reduce((a, m) => a + movementValue(m), 0);
    return {
      rows,
      expiry: sum(["expired"]),
      returned: sum(["customer_return", "supplier_return", "damaged"]),
      refunds: sum(["customer_return"]),
    };
  }, [movements]);

  const shownLosses = useMemo(() => {
    const term = debouncedQ.trim().toLowerCase();
    return losses.rows.filter((m) => {
      if (lossFilter === "expired" && m.type !== "expired") return false;
      if (lossFilter === "returns" && m.type === "expired") return false;
      if (!term) return true;
      return m.productName.toLowerCase().includes(term) || (m.reference || "").toLowerCase().includes(term);
    });
  }, [losses.rows, lossFilter, debouncedQ]);

  const showLevels = (next: Filter) => {
    setLossView(false);
    setFilter(next);
  };
  const showLosses = (next: LossFilter) => {
    setLossView(true);
    setLossFilter(next);
  };

  return (
    <div className="space-y-5">
      {!embedded && (
        <PageHeader
          title={t("title")}
          subtitle={t("subtitle")}
          action={
            <div className="flex gap-2">
              <Button variant="secondary" size="lg" onClick={() => setReportsOpen(true)}>
                <FileText className="w-4 h-4" /> PDF
              </Button>
              <Button variant="hero" size="lg" onClick={() => setOpsOpen(true)}>
                <Repeat className="w-4 h-4" /> {t("operations")}
              </Button>
            </div>
          }
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "levels", label: t("levelsTab"), icon: Boxes, count: all.length },
            { value: "movements", label: t("movementsTab"), icon: HistoryIcon, count: movements.length },
            { value: "documents", label: t("documentsTab"), icon: FileText },
          ]}
        />
        <Button variant="secondary" size="lg" onClick={() => nav("/activity")}>
          <HistoryIcon className="w-4 h-4" /> {t("history")}
        </Button>
      </div>

      {tab === "levels" ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatCard label={t("productsCount")} value={fmtQty(all.length)} />
            <StatCard label={t("stockValue")} value={fmtMoney(totalValue)} />
            <StatCard label={t("low")} value={fmtQty(lowCount)} />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchBar value={q} onChange={setQ} placeholder={t("searchPh")} className="flex-1" />
            <div className="flex flex-wrap gap-1.5 max-h-[7.5rem] overflow-y-auto overflow-x-hidden pb-1">
              <FilterChip active={!lossView && filter === "all"} onClick={() => showLevels("all")}>
                {t("allProducts")}
              </FilterChip>
              <FilterChip active={!lossView && filter === "low"} onClick={() => showLevels("low")}>
                {t("lowStockOnly")}
              </FilterChip>
              <FilterChip active={!lossView && filter === "out"} onClick={() => showLevels("out")}>
                {t("outOfStock")}
              </FilterChip>
              <FilterChip active={lossView && lossFilter === "expired"} onClick={() => showLosses("expired")}>
                {t("expired")}
              </FilterChip>
              <FilterChip active={lossView && lossFilter !== "expired"} onClick={() => showLosses("all")}>
                {t("lossesReturns")}
              </FilterChip>
            </div>
          </div>

          {lossView ? (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold">{t("lossesTitle")}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{t("lossesSubtitle")}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <StatCard label={t("expiryLosses")} value={fmtMoney(losses.expiry)} />
                <StatCard label={t("returnedValue")} value={fmtMoney(losses.returned)} />
                <StatCard label={t("refunds")} value={fmtMoney(losses.refunds)} />
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-[7.5rem] overflow-y-auto overflow-x-hidden pb-1">
                <FilterChip active={lossFilter === "all"} onClick={() => setLossFilter("all")}>
                  {t("lossAll")} ({losses.rows.length})
                </FilterChip>
                <FilterChip active={lossFilter === "expired"} onClick={() => setLossFilter("expired")}>
                  {t("lossExpiries")} ({losses.rows.filter((m) => m.type === "expired").length})
                </FilterChip>
                <FilterChip active={lossFilter === "returns"} onClick={() => setLossFilter("returns")}>
                  {t("lossReturns")} ({losses.rows.filter((m) => m.type !== "expired").length})
                </FilterChip>
              </div>

              {shownLosses.length === 0 ? (
                <EmptyState icon={Boxes} text={t("noLosses")} />
              ) : (
                <div className="surface divide-y divide-border overflow-hidden">
                  {shownLosses.map((m) => (
                    <LossRow key={m.id} movement={m} />
                  ))}
                </div>
              )}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={Boxes} text={t("noMatch")} />
          ) : (
            <div className="surface divide-y divide-border overflow-hidden">
              {levelItems.map((p) => (
                <StockRow key={p.id} product={p} limit={lowStockLimit(p, settings)} />
              ))}
            </div>
          )}
          {!lossView && levelPages > 1 && (
            <div className="flex justify-center items-center gap-2 mt-4">
              <Button variant="secondary" size="sm" onClick={levelPrev} disabled={!levelHasPrev}>←</Button>
              <span className="text-xs text-muted-foreground">Page {levelPage + 1} of {levelPages} · {filtered.length}</span>
              <Button variant="secondary" size="sm" onClick={levelNext} disabled={!levelHasNext}>→</Button>
            </div>
          )}
        </>
      ) : tab === "documents" ? (
        <StockDocsTab initialQuery={urlParams.get("q") || ""} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SearchBar value={mq} onChange={setMq} placeholder={t("searchMovement")} className="flex-1 min-w-[220px]" />
            <DateRangeFilter value={range} onChange={setRange} className="shrink-0" />
            <FilterSheet
              activeCount={(mType !== "all" ? 1 : 0) + (mSort !== "newest" ? 1 : 0)}
              onClear={() => { setMType("all"); setMSort("newest"); }}
              className="h-11 shrink-0"
            >
              <FilterGroup label={tf("sortBy")}>
                <SortSelect value={mSort} onChange={(v) => setMSort(v as MovementSort)} options={[
                  { value: "newest", label: tf("newest") },
                  { value: "oldest", label: tf("oldest") },
                  { value: "qtyHigh", label: tf("qtyHigh") },
                  { value: "qtyLow", label: tf("qtyLow") },
                ]} />
              </FilterGroup>
              <FilterGroup label={tf("movementType")}>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { v: "all", label: tf("allOption") },
                    { v: "in", label: tf("moveIn") },
                    { v: "out", label: tf("moveOut") },
                    { v: "adjust", label: tf("moveAdjust") },
                  ] as const).map((option) => (
                    <button
                      key={option.v}
                      type="button"
                      onClick={() => setMType(option.v)}
                      className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                        mType === option.v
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

          {movementPageItems.length === 0 ? (
            <EmptyState icon={HistoryIcon} text={t("noMovements")} />
          ) : (
            <div className="surface divide-y divide-border overflow-hidden">
              {movementPageItems.map((m) => (
                <MovementRow key={m.id} movement={m} />
              ))}
            </div>
          )}
          {movementTotalPages > 1 && (
            <div className="flex justify-center gap-2 mt-4">
              <Button variant="secondary" size="sm" onClick={movementPrev} disabled={!movementHasPrev}>
                ←
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {movementPage + 1} of {movementTotalPages}
              </span>
              <Button variant="secondary" size="sm" onClick={movementNext} disabled={!movementHasNext}>
                →
              </Button>
            </div>
          )}
        </>
      )}

      <AddStockDialog open={addOpen} onOpenChange={setAddOpen} />
      <ReportsDialog open={reportsOpen} onOpenChange={setReportsOpen} initialKind="stockperf" />
      <StockOperationDialog
        open={opsOpen}
        onOpenChange={setOpsOpen}
        onAddStock={() => {
          setOpsOpen(false);
          setAddOpen(true);
        }}
      />
    </div>
  );
}
