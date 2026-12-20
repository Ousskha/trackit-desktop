import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Eye } from "lucide-react";
import { db } from "@/lib/db";
import { openDebtInvoice } from "@/lib/debt-documents";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import DocActions from "@/components/DocActions";
import DebtInvoiceSummary from "@/components/debts/DebtInvoiceSummary";
import DebtPaymentHistory from "@/components/debts/DebtPaymentHistory";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";

export default function DebtDetailsDialog({ open, onOpenChange, debt }) {
  const { t } = useT(dict);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const payments = useLiveQuery(() => !open || !debt ? [] : db.payments.filter((payment) =>
    payment.refType === debt.kind && (debt.ids.includes(payment.refId) || Boolean(payment.refInvoiceNumber && payment.refInvoiceNumber === debt.ref))
  ).sortBy("date"), [open, debt?.key]);
  const preview = async (type) => {
    if (!debt || busy) return;
    setBusy(true);
    try { setMissing(!await openDebtInvoice(debt, type, t("supplierFallback"))); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4 pe-12"><DialogTitle>{t("debtDocuments")} · {debt?.ref}</DialogTitle></DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto p-5">
          {debt && <DebtInvoiceSummary debt={debt} />}
          {debt && (payments ? <DebtPaymentHistory payments={payments} debt={debt} /> : <p className="text-sm text-muted-foreground" role="status">...</p>)}
          {missing && <p role="alert" className="text-sm text-destructive">{t("missingInvoice")}</p>}
        </div>
        <DialogFooter className="border-t border-border px-5 py-3">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
          <Button variant="hero" disabled={busy || !debt} onClick={() => preview("invoice")}><Eye className="h-4 w-4" />{busy ? "..." : t("viewInvoice")}</Button>
          <DocActions onOpen={preview} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}