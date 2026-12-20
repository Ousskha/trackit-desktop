import * as React from "react";
import { Calendar as CalendarIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { toDateInput } from "@/lib/date-filters";

const COMPLETE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The one date control in the app — identical everywhere:
 *
 * - Icon-only calendar button (same size/style as the top-bar buttons).
 * - Clicking it opens a popover: a manual date input on top (type the
 *   date yourself) and a calendar grid below (click a day to pick it —
 *   one press = done, popover closes).
 * - Typing manually is fully responsive: the value is only committed
 *   once the typed date is complete (YYYY-MM-DD) or the field loses
 *   focus — a half-typed date can never wipe the previous value.
 * - The number pad never opens for dates (see NumberPadHost).
 *
 * Same value/onChange contract as before: onChange receives a synthetic
 * event with target.value = "YYYY-MM-DD". The height class passed by
 * callers (h-9 / h-11 / h-12) sizes the square icon button.
 */
const DateInput = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  (
    { className, value, onChange, onBlur, disabled, id, name, title, "aria-label": ariaLabel, ...props },
    ref,
  ) => {
    const committed = typeof value === "string" ? value : "";
    const [draft, setDraft] = React.useState(committed);
    const [open, setOpen] = React.useState(false);
    const focusedRef = React.useRef(false);

    // Keep the draft in sync when the parent changes the value externally
    // (e.g. loading an existing sale), but never while the user is typing.
    React.useEffect(() => {
      if (!focusedRef.current) setDraft(committed);
    }, [committed]);

    const emit = (next: string) => {
      onChange?.({
        target: { value: next },
        currentTarget: { value: next },
      } as React.ChangeEvent<HTMLInputElement>);
    };

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      setDraft(next);
      // Commit only a complete date. A partial typed value ("2026-12-0")
      // must not reach the parent — that is what made the field disappear
      // after the first digit.
      if (COMPLETE_DATE.test(next)) emit(next);
    };

    const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
      focusedRef.current = false;
      // Leaving the field with a complete typed date commits it; leaving
      // with a partial one restores the last committed value.
      if (COMPLETE_DATE.test(draft)) {
        if (draft !== committed) emit(draft);
      } else {
        setDraft(committed);
      }
      onBlur?.(event);
    };

    const sizeClass = className?.includes("h-12")
      ? "h-12 w-12"
      : className?.includes("h-11")
        ? "h-11 w-11"
        : className?.includes("h-10")
          ? "h-10 w-10"
          : "h-9 w-9";

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            title={title || committed || undefined}
            aria-label={ariaLabel}
            disabled={disabled}
            className={cn(
              "inline-flex items-center justify-center shrink-0 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors disabled:opacity-50 disabled:pointer-events-none",
              sizeClass,
            )}
          >
            <CalendarIcon className="w-4 h-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <div className="p-3 pb-0">
            <input
              type="date"
              ref={ref}
              name={name}
              value={draft}
              onChange={handleChange}
              onFocus={() => {
                focusedRef.current = true;
              }}
              onBlur={handleBlur}
              disabled={disabled}
              aria-label={ariaLabel}
              className="flex h-9 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-primary/50"
              {...props}
            />
          </div>
          <CalendarPicker
            mode="single"
            selected={committed ? new Date(`${committed}T12:00:00`) : undefined}
            onSelect={(d) => {
              if (d) {
                emit(toDateInput(d.getTime()));
                setOpen(false);
              }
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    );
  },
);
DateInput.displayName = "DateInput";

export { DateInput };
