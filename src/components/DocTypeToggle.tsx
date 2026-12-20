import { Receipt, FileText, ScrollText, Printer } from "lucide-react";
import type { DocType } from "@/lib/invoice";
import { useLanguage } from "@/components/LanguageProvider";

/**
 * Document type picker used in the POS cart:
 * 80mm ticket, A4 invoice, A5 sheet, 55mm receipt.
 */
export default function DocTypeToggle({
  value,
  onChange,
  className = "",
}: {
  value: DocType;
  onChange: (v: DocType) => void;
  className?: string;
}) {
  const { t } = useLanguage();
  const item = (v: DocType, label: string, hint: string, Icon: typeof Receipt) => (
    <button
      type="button"
      onClick={() => onChange(v)}
      className={`flex items-center justify-center gap-1.5 rounded-lg border-2 px-2 py-1.5 transition min-w-0 ${
        value === v
          ? "border-primary bg-primary/10 text-primary"
          : "border-border text-muted-foreground hover:border-primary/40"
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span className="text-start leading-tight min-w-0 truncate">
        <span className="block text-[11px] font-bold truncate">{label}</span>
        <span className="block text-[9px] opacity-70 truncate">{hint}</span>
      </span>
    </button>
  );
  return (
    <div className={`grid grid-cols-4 gap-1.5 ${className}`}>
      {item("ticket", t("ticket"), "80mm", Receipt)}
      {item("invoice", t("invoice"), "A4", FileText)}
      {item("a5", t("a5") || "A5", "A5", ScrollText)}
      {item("receipt55", t("receipt55") || "55mm", "55mm", Printer)}
    </div>
  );
}
