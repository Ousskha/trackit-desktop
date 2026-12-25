import { useEffect, useRef, useState } from "react";
import NumberPadDialog from "@/components/NumberPadDialog";

/**
 * Global number-pad host.
 *
 * Every numeric field in the app (type="number", inputMode="decimal"/"numeric",
 * or a field marked with data-numpad) opens the big number-pad window when
 * pressed, instead of relying on the small on-screen keyboard. The pad edits
 * the field's value and fires the same input/change events a real keystroke
 * would, so every existing form handler keeps working untouched.
 *
 * Date fields NEVER open the pad: pressing anywhere on a date field opens
 * the native calendar only. The pad is for numbers (price, quantity, amount…)
 * — never for dates.
 *
 * Fields that must stay plain text inputs opt out with data-numpad="off".
 * The pad's own internal input is excluded.
 */
export default function NumberPadHost() {
  const [target, setTarget] = useState<HTMLInputElement | null>(null);
  const [value, setValue] = useState(0);
  const [title, setTitle] = useState("");
  const [decimals, setDecimals] = useState(true);
  const [min, setMin] = useState(0);
  const [max, setMax] = useState<number | undefined>(undefined);
  const [quickAdds, setQuickAdds] = useState<number[]>([1, 5, 10]);
  const targetRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const el = event.target as HTMLElement | null;
      if (!el || !(el instanceof HTMLInputElement)) return;
      if (el.dataset.numpad === "off") return;
      if (el.closest("[data-numberpad]")) return; // the pad's own field

      // Date fields: never the number pad — the calendar only, wherever the
      // user presses (icon or numbers). Let the native picker open.
      if (el.type === "date" || el.type === "datetime-local" || el.type === "month" || el.type === "week" || el.type === "time") return;

      const isNumber =
        el.type === "number" ||
        el.dataset.numpad === "on" ||
        el.inputMode === "decimal" ||
        el.inputMode === "numeric";
      if (!isNumber || el.disabled || el.readOnly) return;

      // Open the pad instead of focusing the field (no tiny keyboard).
      event.preventDefault();
      targetRef.current = el;
      setTarget(el);
      setValue(parseFloat(el.value || "0") || 0);
      setTitle(el.getAttribute("aria-label") || el.placeholder || el.name || "");
      setDecimals(el.dataset.decimals !== "false");
      setMin(el.dataset.min ? Number(el.dataset.min) : 0);
      setMax(el.dataset.max ? Number(el.dataset.max) : undefined);
      setQuickAdds(
        el.dataset.quickadds
          ? el.dataset.quickadds.split(",").map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
          : [1, 5, 10],
      );
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  // Escape closes only the pad — never the dialog (product form…) underneath it.
  const openRef = useRef(false);
  openRef.current = target !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !openRef.current) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      setTarget(null);
      targetRef.current = null;
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  const apply = (next: number) => {
    const el = targetRef.current;
    if (!el) return;
    const text = String(next);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(el, text);
    else el.value = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };

  return (
    <NumberPadDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          setTarget(null);
          targetRef.current = null;
        }
      }}
      title={title}
      value={value}
      decimals={decimals}
      min={min}
      max={max}
      quickAdds={quickAdds}
      onConfirm={apply}
    />
  );
}
