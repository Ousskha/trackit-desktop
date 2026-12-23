import { useEffect, useState } from "react";
import { db, ensureSettings } from "@/lib/db";
import { fmtMoney } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { settleDebt } from "@/lib/debts";
import { printDebtDoc } from "@/lib/invoice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { FileText, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import DocTypeToggle from "@/components/DocTypeToggle";
import { useT } from "@/hooks/use-t";
import { tDoc } from "@/lib/i18n";
import dict from "@/locales/debts";

function PaymentMethodSelector({ value, onChange, t }) {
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

function paymentToDoc(payment, lang) {
  return {
    invoiceNumber: payment.invoiceNumber,
    id: payment.id,
    date: payment.date,
    type: payment.type,
    partyName:
      payment.partyName ||
      (payment.type === "customer" ? tDoc(lang, "customer") : tDoc(lang, "supplier")),
    amount: payment.amount,
    refInvoiceNumber: payment.refInvoiceNumber,
    refType: payment.refType,
    refTotal: payment.refTotal,
    balanceBefore: payment.balanceBefore,
    balanceAfter: payment.balanceAfter,
    note: payment.note,
    paymentMethod: payment.paymentMethod,
  };
}

/**
 * The one settlement dialog in the app: opened from the Debts list or from a
 * customer/supplier profile, it always pays the selected invoice itself and
 * writes a single linked payment document.
 */
export default function DebtPaymentDialog({ open, onOpenChange, debt, onSettled }) {
  const { t, lang } = useT(dict);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [docType, setDocType] = useState(() => localStorage.getItem("vf_doc_type") || "ticket");
  const [paymentMethod, setPaymentMethod] = useState(
    () => localStorage.getItem("vf_payment_method") || "cash",
  );

  useEffect(() => {
    if (open) {
      setAmount("");
      setSaving(false);
    }
  }, [open, debt?.key]);

  const remaining = debt?.remaining || 0;
  const isSale = debt?.kind === "sale";

  const submit = async (issue) => {
    if (!debt || saving) return;
    const value = parseFloat(amount);
    if (!value || value <= 0) {
      toast.error(t("validAmountError"));
      return;
    }
    if (value > remaining + 0.001) {
      toast.error(t("amountTooLargeError"));
      return;
    }
    localStorage.setItem("vf_doc_type", docType);
    localStorage.setItem("vf_payment_method", paymentMethod);
    setSaving(true);
    try {
      const { receiptNo, paymentId, applied } = await settleDebt(debt, value, paymentMethod);
      await logActivity("debt_payment", `${receiptNo} — ${debt.name} — ${applied.toFixed(2)}`, { type: "payment", id: paymentId });
      toast.success(`${t("settled")} ${receiptNo}`);
      onOpenChange(false);
      onSettled?.();
      if (issue) {
        const settings = await ensureSettings();
        const payment = await db.payments.get(paymentId);
        if (payment) printDebtDoc(paymentToDoc(payment, lang), settings, docType);
      }
    } catch (err) {
      toast.error(err?.message || t("validAmountError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4 pe-10 text-start">
          <DialogTitle className="text-base">
            {isSale ? t("collectDebt") : t("payDebt")} — {debt?.ref || ""}
          </DialogTitle>
        </DialogHeader>

        {remaining <= 0.001 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
            <CheckCircle2 className="w-8 h-8 text-success" />
            <p className="text-sm font-semibold">{t("statusPaid")}</p>
            <p className="text-xs text-muted-foreground">{debt?.name}</p>
          </div>
        ) : (
          <>
            <div className="min-h-0 space-y-3 overflow-y-auto px-5 py-4">
              <div className="rounded-lg border border-border bg-secondary/40 px-3 py-2">
                <p className="truncate text-sm font-medium">{debt?.name}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {t("remainingColon")}:{" "}
                  <strong className="num text-foreground">{fmtMoney(remaining)}</strong>
                  {" · "}
                  {t("ofTotal")} <span className="num">{fmtMoney(debt?.total || 0)}</span>
                </p>
              </div>
              <div>
                <Label>{t("amountPaidNow")}</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="h-12"
                  autoFocus
                />
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setAmount(String(remaining))}>
                  {t("full")}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setAmount(String(remaining / 2))}>
                  {t("half")}
                </Button>
              </div>
              <div>
                <Label>{t("paymentMethod")}</Label>
                <div className="mt-1">
                  <PaymentMethodSelector value={paymentMethod} onChange={setPaymentMethod} t={t} />
                </div>
              </div>
              <DocTypeToggle value={docType} onChange={setDocType} />
            </div>
            <DialogFooter className="border-t border-border px-5 py-3">
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="hero" disabled={saving} onClick={() => submit(false)}>
                  {t("confirm")}
                </Button>
                <Button variant="secondary" disabled={saving} onClick={() => submit(true)}>
                  <FileText className="w-4 h-4" /> {t("issue")}
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}