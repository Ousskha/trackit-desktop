import { useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReportsDialog from "@/components/ReportsDialog";
import { useLanguage } from "@/components/LanguageProvider";
import type { ReportKind } from "@/lib/reports-filtered";

const LABEL = { ar: "تقارير PDF", fr: "Rapports PDF", en: "PDF reports" };

/** Page-level report entry: opens the report dialog with this page's report preselected (date + combined filters, PDF via preview). */
export default function PageReportButton({
  kind, kinds, customerId, supplierId, testId,
}: { kind: ReportKind; kinds?: ReportKind[]; customerId?: number; supplierId?: number; testId?: string }) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="lg" onClick={() => setOpen(true)} data-testid={testId || `page-report-${kind}`}>
        <FileText className="w-4 h-4" /> {LABEL[lang] || LABEL.en}
      </Button>
      {open && (
        <ReportsDialog open={open} onOpenChange={setOpen} filteredOnly initialKind={kind} kinds={kinds || [kind]}
          initialCustomerId={customerId} initialSupplierId={supplierId} />
      )}
    </>
  );
}
