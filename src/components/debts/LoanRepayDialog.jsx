import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/DateInput";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format";
import { todayDateInput } from "@/lib/date-filters";
import { loanRemaining, repayLoan } from "@/lib/loans";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";
import PaymentMethodPicker from "./PaymentMethodPicker";

/** Records a repayment against a loan (principal only, never an expense). */
export default function LoanRepayDialog({ open, onOpenChange, loan }) {
  const { t } = useT(dict);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayDateInput());
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState(
    () => localStorage.getItem("vf_payment_method") || "cash",
  );
  const [saving, setSaving] = useState(false);

  const remaining = loan ? loanRemaining(loan) : 0;

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDate(todayDateInput());
    setNote("");
    setPaymentMethod(localStorage.getItem("vf_payment_method") || "cash");
  }, [open]);

  const submit = async () => {
    if (!loan) return;
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) {
      toast.error(t("validAmountError"));
      return;
    }
    if (amt > remaining + 0.001) {
      toast.error(t("amountTooLargeError"));
      return;
    }
    setSaving(true);
    try {
      const { reference } = await repayLoan(loan.id, {
        amount: amt,
        date: date ? new Date(date).getTime() : Date.now(),
        note: note.trim() || undefined,
        paymentMethod,
      });
      localStorage.setItem("vf_payment_method", paymentMethod);
      toast.success(`${t("repaymentSaved")} ${reference}`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err?.message || t("validAmountError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>{t("repayLoan")} — {loan?.lender}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 gap-3 overflow-y-auto sm:grid-cols-2 [&>p]:sm:col-span-2 [&>div:last-child]:sm:col-span-2">
          <p className="text-sm">
            {t("remainingLoan")}: <strong className="num">{fmtMoney(remaining)}</strong>
          </p>
          <div>
            <Label>{t("repayAmount")}</Label>
            <Input
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-12 num"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setAmount(String(remaining))}>{t("full")}</Button>
            <Button variant="secondary" size="sm" onClick={() => setAmount(String(remaining / 2))}>{t("half")}</Button>
          </div>
          <div>
            <Label>{t("date")}</Label>
            <DateInput value={date} onChange={(e) => setDate(e.target.value)} className="h-12" />
          </div>
          <div>
            <Label>{t("paymentMethod")}</Label>
            <div className="mt-1">
              <PaymentMethodPicker value={paymentMethod} onChange={setPaymentMethod} />
            </div>
          </div>
          <div>
            <Label>{t("note")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-12" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="hero" className="w-full" onClick={submit} disabled={saving}>
            {t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}