import { ensureSettings } from "@/lib/db";
import { printDebtDoc } from "@/lib/invoice";
import { fmtDate, fmtMoney } from "@/lib/format";
import DocActions from "@/components/DocActions";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/debts";

export default function DebtPaymentHistory({ payments, debt }) {
  const { t } = useT(dict);
  const atInvoice = Math.max(0, debt.paid - payments.reduce((sum, payment) => sum + payment.amount, 0));
  const preview = async (payment, type) => printDebtDoc({ ...payment, partyName: payment.partyName || debt.name }, await ensureSettings(), type);
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t("settlementsLog")}</h3>
      {atInvoice > 0.001 && <p className="text-xs text-muted-foreground">{t("paidAtInvoice")}: <span className="num text-foreground">{fmtMoney(atInvoice)}</span></p>}
      {!payments.length && <p className="py-3 text-xs text-muted-foreground">{t("noSettlements")}</p>}
      <div className="divide-y divide-border">
        {payments.map((payment) => (
          <div key={payment.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{payment.invoiceNumber || `#${payment.id}`}</p>
              <p className="text-xs text-muted-foreground">{fmtDate(payment.date)} · {t(payment.paymentMethod || "cash")}</p>
              {payment.balanceAfter != null && <p className="text-xs text-muted-foreground">{t("remainingAfterPayment")}: {fmtMoney(payment.balanceAfter)}</p>}
              {payment.note && <p className="break-words text-xs text-muted-foreground">{payment.note}</p>}
            </div>
            <span className="num text-sm font-semibold">{fmtMoney(payment.amount)}</span>
            <DocActions onOpen={(type) => preview(payment, type)} />
          </div>
        ))}
      </div>
    </section>
  );
}