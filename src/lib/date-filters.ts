export const startOfDay = (d: Date | number = new Date()) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
};

export const endOfDay = (d: Date | number = new Date()) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x.getTime();
};

/** Convert an <input type="date"> value ("YYYY-MM-DD") to a day range. */
export function dateInputToRange(v: string): { start: number; end: number } | null {
  if (!v) return null;
  const dt = parseLocalDate(v);
  if (!dt) return null;
  return { start: startOfDay(dt), end: endOfDay(dt) };
}

export type DateRangePreset =
  | "all"
  | "today"
  | "yesterday"
  | "thisWeek"
  | "thisMonth"
  | "lastMonth"
  | "last3months"
  | "thisYear"
  | "custom";
export type DateRangeInputs = { from: string; to: string };

/** Local-calendar range used by all date-sensitive lists. End dates are inclusive. */
export function dateRangeFromInputs(from: string, to: string): { start?: number; end?: number } | null {
  const start = from ? dateInputToRange(from)?.start : undefined;
  const end = to ? dateInputToRange(to)?.end : undefined;
  if ((from && start === undefined) || (to && end === undefined)) return null;
  if (start !== undefined && end !== undefined && start > end) return null;
  return { start, end };
}

export function dateRangePreset(preset: Exclude<DateRangePreset, "custom">, now = new Date()): DateRangeInputs {
  if (preset === "all") return { from: "", to: "" };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === "today") {
    const value = toDateInput(today.getTime());
    return { from: value, to: value };
  }
  if (preset === "yesterday") {
    today.setDate(today.getDate() - 1);
    const value = toDateInput(today.getTime());
    return { from: value, to: value };
  }
  if (preset === "thisWeek") {
    const mondayOffset = (today.getDay() + 6) % 7;
    const monday = new Date(today);
    monday.setDate(monday.getDate() - mondayOffset);
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);
    return { from: toDateInput(monday.getTime()), to: toDateInput(sunday.getTime()) };
  }
  if (preset === "thisMonth") {
    return {
      from: toDateInput(new Date(today.getFullYear(), today.getMonth(), 1).getTime()),
      to: toDateInput(new Date(today.getFullYear(), today.getMonth() + 1, 0).getTime()),
    };
  }
  if (preset === "last3months") {
    return {
      from: toDateInput(new Date(today.getFullYear(), today.getMonth() - 2, 1).getTime()),
      to: toDateInput(today.getTime()),
    };
  }
  if (preset === "lastMonth") {
    return {
      from: toDateInput(new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime()),
      to: toDateInput(new Date(today.getFullYear(), today.getMonth(), 0).getTime()),
    };
  }
  // thisYear
  return {
    from: toDateInput(new Date(today.getFullYear(), 0, 1).getTime()),
    to: toDateInput(new Date(today.getFullYear(), 11, 31).getTime()),
  };
}

/** For an <input type="date"> default value from a timestamp. */
export function toDateInput(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function todayDateInput(): string {
  return toDateInput(Date.now());
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

/**
 * Timestamp to store for a document dated with an <input type="date"> value.
 * Today (or empty / future) keeps the real current time; another past day is
 * stored at 12:00 local time of that day.
 */
export function docTimestamp(dateInput?: string): number {
  const now = Date.now();
  if (!dateInput || dateInput === todayDateInput()) return now;
  const dt = parseLocalDate(dateInput);
  if (!dt) return now;
  const ts = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 12, 0, 0, 0).getTime();
  return ts > now ? now : ts;
}
