import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";

/** Three-way cash / cheque / transfer picker shared by the loan dialogs. */
export default function PaymentMethodPicker({ value, onChange }) {
  const { t } = useT(dict);
  const methods = [
    { v: "cash", label: t("cash") },
    { v: "cheque", label: t("cheque") },
    { v: "transfer", label: t("transfer") },
  ];
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {methods.map((m) => (
        <button
          key={m.v}
          type="button"
          onClick={() => onChange(m.v)}
          className={`h-9 rounded-md border text-xs font-medium transition-colors ${
            value === m.v
              ? "border-primary bg-secondary text-foreground"
              : "border-border text-muted-foreground hover:border-primary/40"
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}