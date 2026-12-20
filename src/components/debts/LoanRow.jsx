import { useState } from "react";
import { confirmAction } from "@/lib/platform";
import { ChevronDown, HandCoins, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtMoney } from "@/lib/format";
import { deleteLoan, deleteRepayment, loanRemaining } from "@/lib/loans";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";
import LoanRepayDialog from "./LoanRepayDialog";

/** One borrowed amount: balance, progress, repayment history and actions. */
export default function LoanRow({ loan, repayments, onEdit }) {
  const { t } = useT(dict);
  const [repayOpen, setRepayOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const remaining = loanRemaining(loan);
  const settled = remaining <= 0.001;
  const progress = loan.amount > 0 ? Math.min(100, ((loan.paid || 0) / loan.amount) * 100) : 0;
  const initial = (loan.lender || "?").trim().charAt(0).toUpperCase();

  const methodLabel = (m) =>
    m === "cheque" ? t("cheque") : m === "transfer" ? t("transfer") : t("cash");

  const removeLoan = async () => {
    if (!(await confirmAction(t("confirmDeleteLoan")))) return;
    await deleteLoan(loan.id);
    toast.success(t("loanDeleted"));
  };

  const removeRepayment = async (repayment) => {
    if (!(await confirmAction(t("confirmDeleteRepayment")))) return;
    await deleteRepayment(repayment);
    toast.success(t("repaymentDeleted"));
  };

  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center font-semibold text-xs shrink-0">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm truncate">{loan.lender}</p>
          <p className="text-[11px] text-muted-foreground truncate">
            {loan.reference} · {fmtDate(loan.date)}
            {loan.dueDate ? ` · ${t("dueDate")}: ${fmtDate(loan.dueDate)}` : ""}
          </p>
        </div>
        <div className="text-end shrink-0">
          <p className={`num font-semibold text-sm ${settled ? "text-muted-foreground" : "text-destructive"}`}>
            {fmtMoney(remaining)}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {t("ofTotal")} {fmtMoney(loan.amount)}
          </p>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 rounded-full bg-secondary overflow-hidden">
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
        </div>
        <span className="text-[10px] text-muted-foreground num shrink-0">
          {Math.round(progress)}%
        </span>
      </div>

      <div className="mt-2 flex items-center justify-end gap-1">
        {settled ? (
          <span className="text-[10px] px-2 py-0.5 rounded-md bg-success/15 text-success font-medium">
            {t("statusPaid")}
          </span>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setRepayOpen(true)}>
            <HandCoins className="w-3.5 h-3.5" /> {t("repayShort")}
          </Button>
        )}
        <button
          onClick={() => setHistoryOpen((v) => !v)}
          className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition"
          title={t("repayments")}
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${historyOpen ? "rotate-180" : ""}`} />
        </button>
        <button
          onClick={() => onEdit(loan)}
          className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition"
          title={t("edit")}
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          onClick={removeLoan}
          className="p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition"
          title={t("delete")}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {historyOpen && (
        <div className="mt-2 rounded-lg border border-border divide-y divide-border">
          {repayments.length === 0 ? (
            <p className="px-3 py-2 text-[11px] text-muted-foreground">{t("noRepayments")}</p>
          ) : (
            repayments.map((r) => (
              <div key={r.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                <span className="text-muted-foreground whitespace-nowrap">{fmtDate(r.date)}</span>
                <span className="text-muted-foreground whitespace-nowrap">{methodLabel(r.paymentMethod)}</span>
                <span className="text-[10px] text-muted-foreground/70 truncate">{r.reference}</span>
                <span className="num font-medium ms-auto whitespace-nowrap">{fmtMoney(r.amount)}</span>
                <button
                  onClick={() => removeRepayment(r)}
                  className="p-1 rounded text-muted-foreground hover:text-destructive transition"
                  title={t("delete")}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      <LoanRepayDialog open={repayOpen} onOpenChange={setRepayOpen} loan={loan} />
    </div>
  );
}