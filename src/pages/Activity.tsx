import { useLiveQuery } from "dexie-react-hooks";
import { confirmAction } from "@/lib/platform";
import { useMemo, useState } from "react";
import { db } from "@/lib/db";
import { labelForAction } from "@/lib/activity";
import { resolveActivityHref } from "@/lib/deeplink";
import { useNavigate } from "@/lib/router";
import DateRangeFilter, {
  emptyRange,
  inDateRange,
  rangeBounds,
  type DateRangeValue,
} from "@/components/ui/date-range-filter";
import { Activity as ActivityIcon, Trash2, Users as UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import SearchBar from "@/components/SearchBar";
import { useT } from "@/hooks/use-t";
import PageHeader from "@/components/ui/page-header";
import StatCard from "@/components/ui/stat-card";
import EmptyState from "@/components/ui/empty-state";
import dict from "@/locales/activity";
import { localeOf } from "@/lib/i18n";
import { usePagination, useDebouncedValue } from "@/lib/performance";

export default function ActivityPage() {
  const { t, lang } = useT(dict);
  const rows = useLiveQuery(() => db.activity.orderBy("date").reverse().limit(2000).toArray(), []);
  const nav = useNavigate();
  const openEntry = async (r: Parameters<typeof resolveActivityHref>[0]) => {
    const href = await resolveActivityHref(r);
    if (href) nav(href);
  };
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 100);
  const [range, setRange] = useState<DateRangeValue>(emptyRange());
  const bounds = useMemo(() => rangeBounds(range), [range]);

  const list = useMemo(() => {
    const tq = debouncedQ.trim().toLowerCase();
    return (rows || []).filter((r) => {
      if (!inDateRange(r.date, bounds)) return false;
      if (!tq) return true;
      return (
        labelForAction(r.action, lang).toLowerCase().includes(tq) ||
        (r.details || "").toLowerCase().includes(tq) ||
        (r.userName || "").toLowerCase().includes(tq)
      );
    });
  }, [rows, debouncedQ, bounds.start, bounds.end, lang]);

  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev } = usePagination(list, 50);

  const clearAll = async () => {
    if (!(await confirmAction(t("confirmClear")))) return;
    await db.activity.clear();
    toast.success(t("cleared"));
  };

  const uniqueUsers = new Set((rows || []).map((r) => r.userName || "—")).size;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayCount = (rows || []).filter((r) => r.date >= startOfToday.getTime()).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        subtitle={t("shownCount", { count: list.length })}
        action={
          <Button variant="ghost" onClick={clearAll} className="text-destructive">
            <Trash2 className="w-4 h-4" /> {t("clear")}
          </Button>
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <StatCard inverse label={t("totalEntries")} value={list.length} icon={ActivityIcon} />
        <StatCard label={t("todayEntries")} value={todayCount} icon={ActivityIcon} />
        <StatCard label={t("activeUsers")} value={uniqueUsers} icon={UsersIcon} />
      </div>

      <div className="flex gap-2">
        <SearchBar value={q} onChange={setQ} placeholder={t("searchPlaceholder")} className="flex-1" />
        <DateRangeFilter value={range} onChange={setRange} className="shrink-0" />
      </div>

      <div className="vf-table-shell">
        {pageItems.length === 0 ? (
          <EmptyState icon={ActivityIcon} text={t("noActivity")} className="border-0 rounded-none" />
        ) : (
          <>
            <div className="hidden md:grid grid-cols-[1fr_180px_180px] gap-3 px-4 py-3 border-b border-border bg-secondary/50">
              <span className="eyebrow">{t("action")}</span>
              <span className="eyebrow">{t("user")}</span>
              <span className="eyebrow text-end">{t("time")}</span>
            </div>
            <div className="divide-y divide-border">
              {pageItems.map((r) => (
                <div key={r.id} onClick={() => openEntry(r)} className="grid grid-cols-1 md:grid-cols-[1fr_180px_180px] gap-2 md:gap-3 items-center px-4 py-3 hover:bg-secondary/40 transition-colors cursor-pointer">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-secondary text-muted-foreground flex items-center justify-center shrink-0">
                      <ActivityIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-[13px] truncate">{labelForAction(r.action, lang)}</p>
                      {r.details && <p className="text-[11px] text-muted-foreground truncate">{r.details}</p>}
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate md:px-0 ps-10 md:ps-0">
                    {r.userName || t("unknownUser")}
                  </div>
                  <div className="text-[11px] text-muted-foreground md:text-end ps-10 md:ps-0 whitespace-nowrap">
                    {new Date(r.date).toLocaleString(localeOf(lang))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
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
    </div>
  );
}
