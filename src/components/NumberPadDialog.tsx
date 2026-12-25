import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Delete, Check } from "lucide-react";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/number-pad-dialog";

export type NumberPadProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  /** current value */
  value: number;
  /** unit suffix, e.g. "علبة" */
  unit?: string;
  /** allow decimals */
  decimals?: boolean;
  min?: number;
  max?: number;
  quickAdds?: number[];
  onConfirm: (value: number) => void;
};

const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3"];

export default function NumberPadDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  value,
  unit,
  decimals = true,
  min = 0,
  max,
  quickAdds = [1, 5, 10],
  onConfirm,
}: NumberPadProps) {
  const { t } = useT(dict);
  const [buf, setBuf] = useState("");
  const [fresh, setFresh] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setBuf(formatInit(value));
      setFresh(true);
    }
  }, [open, value]);

  // Focus the field as soon as the pad opens so the user can type directly.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 60);
    return () => clearTimeout(id);
  }, [open]);

  const current = parseFloat(buf || "0") || 0;
  const invalid =
    current < min || (typeof max === "number" && current > max) || buf === "";

  const push = (k: string) => {
    setBuf((prev) => {
      const base = fresh ? "" : prev;
      setFresh(false);
      if (k === "." ) {
        if (!decimals) return base;
        if (base.includes(".")) return base;
        return (base || "0") + ".";
      }
      const next = (base === "0" ? "" : base) + k;
      return next.slice(0, 10);
    });
  };

  const backspace = () => {
    setFresh(false);
    setBuf((prev) => prev.slice(0, -1));
  };

  const clear = () => {
    setFresh(false);
    setBuf("");
  };

  const bump = (n: number) => {
    setFresh(false);
    setBuf(String(round(Math.max(min, current + n))));
  };

  const confirm = () => {
    if (invalid) return;
    onConfirm(round(current));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[340px] p-4 gap-3 [&_.absolute.end-4.top-4]:z-10">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="text-base">{title}</DialogTitle>
          {subtitle && (
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          )}
        </DialogHeader>

        <div data-numberpad className="rounded-xl bg-secondary px-4 py-3 flex items-center gap-3">
          <span className="text-xs text-muted-foreground shrink-0">{unit || ""}</span>
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={buf}
            onChange={(e) => {
              setFresh(false);
              setBuf(sanitize(e.target.value, decimals));
            }}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={title}
            className={`w-full min-w-0 bg-transparent text-end text-3xl font-extrabold tabular-nums outline-none ${
              invalid ? "text-destructive" : "gradient-text"
            }`}
          />
        </div>

        {typeof max === "number" && (
          <p className="text-[11px] text-muted-foreground text-center -mt-1">
            {t("max", { max })}
          </p>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          {quickAdds.map((n) => (
            <Button
              key={n}
              type="button"
              variant="secondary"
              size="sm"
              className="h-9 text-xs font-bold"
              onClick={() => bump(n)}
            >
              +{n}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {KEYS.map((k) => (
            <PadKey key={k} onClick={() => push(k)}>
              {k}
            </PadKey>
          ))}
          <PadKey onClick={() => push(decimals ? "." : "0")}>
            {decimals ? "." : "0"}
          </PadKey>
          <PadKey onClick={() => push("0")}>0</PadKey>
          <PadKey onClick={backspace} variant="muted">
            <Delete className="w-5 h-5 mx-auto" />
          </PadKey>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <Button type="button" variant="ghost" className="h-12 text-xs" onClick={clear}>
            {t("clear")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="h-12 text-xs"
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            variant="hero"
            className="h-12 text-xs"
            disabled={invalid}
            onClick={confirm}
            data-testid="numpad-confirm"
          >
            <Check className="w-4 h-4" /> {t("confirm")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PadKey({
  children,
  onClick,
  variant,
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: "muted";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-12 rounded-xl text-lg font-extrabold transition active:scale-95 ${
        variant === "muted"
          ? "bg-destructive/10 text-destructive hover:bg-destructive/20"
          : "bg-secondary hover:bg-secondary/70"
      }`}
    >
      {children}
    </button>
  );
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

function formatInit(v: number) {
  if (!v && v !== 0) return "";
  return String(round(v));
}

/** Keeps digits (and one decimal separator) when the user types on a keyboard. */
function sanitize(value: string, decimals: boolean) {
  const cleaned = value.replace(decimals ? /[^\d.]/g : /[^\d]/g, "");
  const [head, ...rest] = cleaned.split(".");
  return rest.length ? `${head}.${rest.join("").slice(0, 3)}` : head;
}
