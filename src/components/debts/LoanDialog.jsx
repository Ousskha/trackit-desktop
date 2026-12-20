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
import { todayDateInput } from "@/lib/date-filters";
import { createLoan, updateLoan } from "@/lib/loans";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";
import PaymentMethodPicker from "./PaymentMethodPicker";

/** Create or edit a borrowed amount (loan received). */
export default function LoanDialog({ open, onOpenChange, editing }) {
  const { t } = useT(dict);
  const [lender, setLender] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayDateInput());
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState(
    () => localStorage.getItem("vf_payment_method") || "cash",
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setLender(editing.lender);
      setAmount(String(editing.amount));
      setDate(new Date(editing.date).toISOString().slice(0, 10));
      setDueDate(editing.dueDate ? new Date(editing.dueDate).toISOString().slice(0, 10) : "");
      setNote(editing.note || "");
      setPaymentMethod(editing.paymentMethod || "cash");
    } else {
      setLender("");
      setAmount("");
      setDate(todayDateInput());
      setDueDate("");
      setNote("");
      setPaymentMethod(localStorage.getItem("vf_payment_method") || "cash");
    }
  }, [open, editing]);

  const save = async () => {
    const name = lender.trim();
    const amt = parseFloat(amount);
    if (!name) {
      toast.error(t("lender"));
      return;
    }
    if (!amt || amt <= 0) {
      toast.error(t("validAmountError"));
      return;
    }
    if (editing && amt < (editing.paid || 0) - 0.001) {
      toast.error(t("amountBelowPaid"));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        lender: name,
        amount: amt,
        date: date ? new Date(date).getTime() : Date.now(),
        dueDate: dueDate ? new Date(dueDate).getTime() : undefined,
        note: note.trim() || undefined,
        paymentMethod,
      };
      if (editing?.id) await updateLoan(editing.id, payload);
      else await createLoan(payload);
      localStorage.setItem("vf_payment_method", paymentMethod);
      toast.success(t("loanSaved"));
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
          <DialogTitle>{editing ? t("editLoan") : t("newLoan")}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 gap-3 overflow-y-auto sm:grid-cols-2 [&>.grid]:sm:col-span-2 [&>div:nth-child(4)]:sm:col-span-2 [&>div:last-child]:sm:col-span-2">
          <div>
            <Label>{t("lender")}</Label>
            <Input
              value={lender}
              onChange={(e) => setLender(e.target.value)}
              placeholder={t("lenderPlaceholder")}
              className="h-12"
            />
          </div>
          <div>
            <Label>{t("loanAmount")}</Label>
            <Input
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-12 num"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{t("loanDate")}</Label>
              <DateInput value={date} onChange={(e) => setDate(e.target.value)} className="h-12" />
            </div>
            <div>
              <Label>{t("dueDate")}</Label>
              <DateInput value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-12" />
            </div>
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
          <div className="grid grid-cols-2 gap-2 w-full">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button variant="hero" onClick={save} disabled={saving}>{t("save")}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}