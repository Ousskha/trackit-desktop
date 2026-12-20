import { useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { fr as frLocale, enGB as enLocale } from "date-fns/locale";
import { arMA as arLocale } from "date-fns/locale/ar-MA";
import { CalendarDays, ChevronDown, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import DateRangeCalendarDialog from "@/components/DateRangeCalendarDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/hooks/use-t";
import { dateRangeFromInputs, dateRangePreset, toDateInput, type DateRangeInputs, type DateRangePreset } from "@/lib/date-filters";
import { localeOf } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import dict from "@/locales/date-range";

export type DateRangeValue = DateRangeInputs;

/** The only presets the app offers — nothing else belongs in this list. */
const PRESETS: DateRangePreset[] = ["today", "yesterday", "thisWeek", "thisMonth", "lastMonth", "last3months", "thisYear"];

const PRESET_LABEL: Record<DateRangePreset, string> = {
  all: "all",
  today: "today",
  yesterday: "yesterday",
  thisWeek: "thisWeek",
  thisMonth: "thisMonth",
  lastMonth: "lastMonth",
  last3months: "last3months",
  thisYear: "thisYear",
  custom: "custom",
};

export function emptyRange(): DateRangeValue {
  return { from: "", to: "" };
}

/** Inclusive [start, end] timestamps for the selected range (undefined = unbounded). */
export function rangeBounds(value: DateRangeValue): { start?: number; end?: number } {
  return dateRangeFromInputs(value.from, value.to) || {};
}

export function inDateRange(ts: number, bounds: { start?: number; end?: number }): boolean {
  if (bounds.start !== undefined && ts < bounds.start) return false;
  if (bounds.end !== undefined && ts > bounds.end) return false;
  return true;
}

export function hasRange(value: DateRangeValue): boolean {
  return Boolean(value.from || value.to);
}

/**
 * The one date control in the app: a single calendar button that opens a panel
 * with the period presets and a From/To calendar. One control per toolbar —
 * never a separate preset dropdown beside it.
 */
export default function DateRangeFilter({
  value,
  onChange,
  className,
  presets = true,
}: {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  className?: string;
  presets?: boolean;
}) {
  const { t, lang } = useT(dict);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"presets" | "custom">("presets");
  const [draft, setDraft] = useState<DateRangeValue>(value);

  const activePreset = useMemo<DateRangePreset>(() => {
    if (!value.from && !value.to) return "all";
    for (const preset of PRESETS) {
      if (preset === "all") continue;
      const p = dateRangePreset(preset);
      if (p.from === value.from && p.to === value.to) return preset;
    }
    return "custom";
  }, [value.from, value.to]);

  const draftSelected = useMemo<DateRange | undefined>(() => {
    if (!draft.from && !draft.to) return undefined;
    return {
      from: draft.from ? new Date(`${draft.from}T12:00:00`) : undefined,
      to: draft.to ? new Date(`${draft.to}T12:00:00`) : undefined,
    };
  }, [draft.from, draft.to]);

  const formatDay = (input: string) => {
    const d = new Date(`${input}T12:00:00`);
    if (isNaN(d.getTime())) return input;
    return d.toLocaleDateString(localeOf(lang), { day: "2-digit", month: "short", year: "numeric" });
  };

  const summary = !hasRange(value)
    ? t("all")
    : activePreset !== "custom"
    ? t(PRESET_LABEL[activePreset])
    : value.from && value.to
    ? `${formatDay(value.from)} — ${formatDay(value.to)}`
    : value.from
    ? `${t("from")} ${formatDay(value.from)}`
    : `${t("to")} ${formatDay(value.to)}`;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setMode("presets");
      setDraft(value);
    }
  };

  const openCustom = () => {
    setDraft(value);
    setMode("custom");
  };

  const pickRange = (range?: DateRange) => {
    if (!range?.from) {
      setDraft(emptyRange());
      return;
    }
    setDraft({
      from: toDateInput(range.from.getTime()),
      to: range.to ? toDateInput(range.to.getTime()) : "",
    });
  };

  const applyCustom = () => {
    if (!draft.from && !draft.to) {
      onChange(emptyRange());
    } else {
      const from = draft.from || draft.to;
      const to = draft.to || draft.from;
      onChange({ from, to });
    }
    setOpen(false);
  };

  const reset = () => {
    onChange(emptyRange());
    setDraft(emptyRange());
    setMode("presets");
  };

  return (
    <>
    <Popover open={open && mode === "presets"} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("chooseDates")}
          title={summary}
          aria-expanded={open}
          className={cn(
            "inline-flex h-11 min-w-[176px] items-center justify-between gap-2 rounded-xl border bg-card px-3 text-xs font-medium transition-colors hover:border-primary/40",
            hasRange(value) ? "border-primary/50 text-foreground" : "border-border text-muted-foreground",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <CalendarDays className="w-4 h-4 shrink-0 text-primary" />
            <span className="truncate">{summary}</span>
          </span>
          <ChevronDown className={cn("w-3.5 h-3.5 shrink-0 transition-transform", open && "rotate-180")} />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        collisionPadding={12}
        onCloseAutoFocus={(event) => { if (mode === "custom") event.preventDefault(); }}
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[340px] max-w-[calc(100vw-24px)] flex-col overflow-hidden p-0"
      >
          <div className="flex min-h-0 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            <p className="eyebrow">{t("title")}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={activePreset === preset}
                  onClick={() => {
                    onChange(dateRangePreset(preset));
                    setOpen(false);
                  }}
                  className={cn(
                    "h-9 rounded-lg border text-xs font-medium transition-colors",
                    activePreset === preset
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {t(PRESET_LABEL[preset])}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openCustom}
              className={cn(
                "flex h-9 w-full items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-colors",
                activePreset === "custom"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              {t("custom")}
            </button>

            </div>
            <div className="flex shrink-0 items-center justify-between border-t border-border bg-popover p-2">
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-[11px]"
                disabled={!hasRange(value)}
                onClick={reset}
              >
                <RotateCcw className="w-3.5 h-3.5" /> {t("all")}
              </Button>
              <Button variant="secondary" size="sm" className="h-8 px-3 text-[11px]" onClick={() => setOpen(false)}>
                {t("cancel")}
              </Button>
            </div>
          </div>
      </PopoverContent>
    </Popover>
    <DateRangeCalendarDialog
      open={open && mode === "custom"} onOpenChange={(next: boolean) => !next && setOpen(false)}
      draft={draft} selected={draftSelected} onSelect={pickRange} formatDay={formatDay}
      locale={lang === "ar" ? arLocale : lang === "fr" ? frLocale : enLocale} lang={lang} t={t}
      onReset={reset} onCancel={() => setMode("presets")} onApply={applyCustom}
    />
    </>
  );
}
