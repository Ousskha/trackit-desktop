import { useEffect, useState } from "react";
import { Ban, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/invoice-void";
import { fmtMoney } from "@/lib/format";
import { analyzePurchaseVoid, analyzeSaleVoid, voidPurchase, voidSale, type VoidAnalysis } from "@/lib/invoice-void";

export type VoidTarget = { kind: "sale"; id: number } | { kind: "purchase"; ids: number[] };

/** Confirmation + reason + consequences for cancelling an invoice. Never deletes anything. */
export default function VoidInvoiceDialog({ target, onClose }: { target: VoidTarget | null; onClose: () => void }) {
  const { t } = useT(dict);
  const [info, setInfo] = useState<VoidAnalysis | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setInfo(null); setReason("");
    if (!target) return;
    let live = true;
    (target.kind === "sale" ? analyzeSaleVoid(target.id) : analyzePurchaseVoid(target.ids)).then((a) => live && setInfo(a));
    return () => { live = false; };
  }, [target]);
  const items = (info?.items || []).map((i) => `${i.name} ×${i.qty}`).join(", ");
  const blockText = (b: VoidAnalysis["blockers"][number]) => {
    if (b.code === "has_returns") return t("has_returns", { docs: b.docs.join(", ") });
    if (b.code === "stock_too_low") return t("stock_too_low", { product: b.product, have: b.have, need: b.need });
    return t(b.code);
  };
  const submit = async () => {
    if (!target || !info?.ok || reason.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      if (target.kind === "sale") await voidSale(target.id, reason); else await voidPurchase(target.ids, reason);
      toast.success(t("done"));
      onClose();
    } catch (e: any) {
      toast.error(`${t("failed")}${e?.message ? ` — ${e.message}` : ""}`);
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg" data-testid="void-dialog">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Ban className="w-5 h-5 text-destructive" />{target?.kind === "purchase" ? t("titlePurchase") : t("titleSale")}</DialogTitle></DialogHeader>
        {!info ? <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground text-xs">{t("warn")}</p>
            <div className="rounded-lg border border-border p-3 grid grid-cols-2 gap-y-1">
              <span className="text-muted-foreground">{t("invoice")}</span><strong className="num text-end">{info.number || "—"}</strong>
              <span className="text-muted-foreground">{t("party")}</span><strong className="text-end truncate">{info.partyName || "—"}</strong>
              <span className="text-muted-foreground">{t("total")}</span><strong className="num text-end">{fmtMoney(info.total)}</strong>
              <span className="text-muted-foreground">{t("paid")}</span><strong className="num text-end">{fmtMoney(info.paidTotal)}</strong>
            </div>
            {info.blockers.length > 0 ? (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 space-y-1" data-testid="void-blockers">
                <p className="font-semibold text-destructive">{t("blocked")}</p>
                {info.blockers.map((b, i) => <p key={i} className="text-xs">{blockText(b)}</p>)}
              </div>
            ) : (
              <div className="rounded-lg bg-secondary/60 p-3 space-y-1 text-xs" data-testid="void-effects">
                <p className="font-semibold text-sm">{t("effects")}</p>
                {items && <p>{target?.kind === "purchase" ? t("stockRemove", { items }) : t("stockRestore", { items })}</p>}
                <p>{t("debtGone")}</p>
                {info.refund > 0 && <p>{t("refund", { amount: fmtMoney(info.refund) })}</p>}
                {info.paidTotal > 0 && <p className="font-medium">{t("refundNote", { paid: fmtMoney(info.paidTotal) })}</p>}
              </div>
            )}
            <label className="block space-y-1"><span className="text-muted-foreground">{t("reason")}</span>
              <Input data-testid="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} maxLength={200} /></label>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={onClose} disabled={busy}>{t("back")}</Button>
              <Button variant="destructive" data-testid="void-confirm" disabled={!info.ok || reason.trim().length < 3 || busy} onClick={submit}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />} {t("confirm")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
