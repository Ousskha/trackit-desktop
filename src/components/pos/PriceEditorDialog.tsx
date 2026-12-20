import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Delete } from "lucide-react";
import { PadKey } from "@/components/NumberPadDialog";

export type PriceTierOption = { id: string; label: string; price: number };

const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3"];

/**
 * Price editor for one cart line — the same dialog, field, keypad and buttons
 * as the quantity pad, so both editors are one tool. Optional `tiers` sit at
 * the top: picking one loads that category's price, typing always wins. The
 * change is applied only on Confirm.
 */
export default function PriceEditorDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  value,
  unit,
  tiers = [],
  confirmLabel,
  cancelLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  value: number;
  unit?: string;
  tiers?: PriceTierOption[];
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: (price: number, tierId: string | null) => void;
}) {
  const [buf, setBuf] = useState("");
  const [tier, setTier] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setBuf(formatInit(value));
    setFresh(true);
    setTier(null);
  }, [open, value]);

  // Focus the field as soon as the dialog opens so the user can type directly.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 60);
    return () => clearTimeout(id);
  }, [open]);

  const current = parseFloat(buf || "0") || 0;
  const invalid = buf === "" || !(current > 0);

  const push = (k: string) => {
    setTier(null);
    const base = fresh ? "" : buf;
    setFresh(false);
    if (k === ".") {
      if (base.includes(".")) return;
      setBuf((base || "0") + ".");
      return;
    }
    setBuf(((base === "0" ? "" : base) + k).slice(0, 10));
  };

  const backspace = () => {
    setFresh(false);
    setBuf((prev) => prev.slice(0, -1));
  };

  const pickTier = (option: PriceTierOption) => {
    setTier(option.id);
    setFresh(false);
    setBuf(formatInit(option.price));
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  const confirm = () => {
    if (invalid) return;
    onConfirm(round(current), tier);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[340px] p-4 gap-3 [&_.absolute.end-4.top-4]:z-10">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="text-base">{title}</DialogTitle>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </DialogHeader>

        {tiers.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5">
            {tiers.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => pickTier(option)}
                aria-pressed={tier === option.id}
                className={`rounded-xl border px-1 py-2 text-center transition-colors ${
                  tier === option.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span className="block text-[11px] font-semibold truncate">{option.label}</span>
                <span className="block num text-[10px] opacity-80 truncate">{round(option.price)}</span>
              </button>
            ))}
          </div>
        )}

        <div className="rounded-xl bg-secondary px-4 py-3 flex items-center gap-3">
          <span className="text-xs text-muted-foreground shrink-0">{unit || ""}</span>
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={buf}
            onChange={(e) => {
              setTier(null);
              setFresh(false);
              setBuf(sanitize(e.target.value));
            }}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={title}
            className={`w-full min-w-0 bg-transparent text-end text-3xl font-extrabold tabular-nums outline-none ${
              invalid ? "text-destructive" : "gradient-text"
            }`}
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {KEYS.map((k) => (
            <PadKey key={k} onClick={() => push(k)}>
              {k}
            </PadKey>
          ))}
          <PadKey onClick={() => push(".")}>.</PadKey>
          <PadKey onClick={() => push("0")}>0</PadKey>
          <PadKey onClick={backspace} variant="muted">
            <Delete className="w-5 h-5 mx-auto" />
          </PadKey>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <Button type="button" variant="secondary" className="h-12 text-xs" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button type="button" variant="hero" className="h-12 text-xs" disabled={invalid} onClick={confirm}>
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function formatInit(v: number) {
  if (!v && v !== 0) return "";
  return String(round(v));
}

function sanitize(value: string) {
  const cleaned = value.replace(/[^\d.]/g, "");
  const [head, ...rest] = cleaned.split(".");
  return rest.length ? `${head}.${rest.join("").slice(0, 2)}` : head;
}