import { useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReportsDialog from "@/components/ReportsDialog";
import { useLanguage } from "@/components/LanguageProvider";

const LABEL = { ar: "كشف حساب", fr: "Relevé de compte", en: "Account statement" };

/** Opens this customer's / supplier's statement directly (date filter, then preview → print / PDF / share). */
export default function PartyStatementButton({ type, id, variant = "icon" }: { type: "customer" | "supplier"; id: number; variant?: "icon" | "full" }) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const label = LABEL[lang] || LABEL.en;
  return (
    <>
      {variant === "icon" ? (
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setOpen(true)} title={label} aria-label={label} data-testid={`statement-${type}-${id}`}>
          <FileText className="w-3.5 h-3.5" />
        </Button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)} data-testid={`statement-full-${type}-${id}`}>
          <FileText className="w-3.5 h-3.5" /> {label}
        </Button>
      )}
      {open && (
        <ReportsDialog open={open} onOpenChange={setOpen} filteredOnly lockParty initialKind="statement" kinds={["statement"]}
          initialCustomerId={type === "customer" ? id : undefined} initialSupplierId={type === "supplier" ? id : undefined} />
      )}
    </>
  );
}
