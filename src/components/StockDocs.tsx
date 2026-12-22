import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type StockDoc } from "@/lib/db";
import { useSettings } from "@/lib/live-store";
import { useLanguage } from "@/components/LanguageProvider";
import DocActions, { type ShareMode } from "@/components/DocActions";
import EmptyState from "@/components/ui/empty-state";
import SearchBar from "@/components/SearchBar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileText, Scale } from "lucide-react";
import { fmtMoney, fmtDate } from "@/lib/format";
import { previewStockDoc, stockDocKindLabel, stockDocPayload, stockDocText } from "@/lib/stock-doc";
import { docTypeOf, type DocType } from "@/lib/invoice";
import { openPdfShare } from "@/lib/pdf-share";
import { openWhatsApp as openWhatsAppChat } from "@/lib/doc-pdf";
import { reconcileStock, type ReconRow } from "@/lib/stock-ops";
import { usePagination } from "@/lib/performance";
import { useOpenParam } from "@/hooks/use-open-param";
import type { Lang } from "@/lib/i18n";

const T = {
  ar: { none: "لا توجد وثائق مخزون بعد", search: "بحث برقم الوثيقة أو المنتج أو الطرف", recon: "مطابقة المخزون", reconTitle: "مطابقة المخزون مع سجل الحركات", ok: "كل المنتجات متطابقة مع السجل", checked: "منتجات تم فحصها", displayed: "المعروض", ledger: "حسب السجل", diff: "الفرق", breaks: "انقطاعات", fixHint: "لتصحيح فرق استعمل عملية «جرد» أو «تسوية» — تُسجَّل كوثيقة بسببها." },
  fr: { none: "Aucun document de stock", search: "Rechercher par n°, produit ou tiers", recon: "Rapprochement", reconTitle: "Rapprochement stock / mouvements", ok: "Tous les produits correspondent au journal", checked: "produits vérifiés", displayed: "Affiché", ledger: "Journal", diff: "Écart", breaks: "Ruptures", fixHint: "Pour corriger un écart, utilisez « Inventaire » ou « Ajustement » — enregistré comme document avec motif." },
  en: { none: "No stock documents yet", search: "Search by number, product or party", recon: "Reconcile", reconTitle: "Stock vs movement ledger", ok: "Every product matches its ledger", checked: "products checked", displayed: "Displayed", ledger: "Ledger", diff: "Diff", breaks: "Chain breaks", fixHint: "To correct a difference use “Inventory” or “Adjustment” — it is saved as a document with its reason." },
};

export function ReconcileDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { lang } = useLanguage();
  const x = T[lang as keyof typeof T] || T.en;
  const [res, setRes] = useState<{ rows: ReconRow[]; checked: number } | null>(null);
  useEffect(() => { if (open) { setRes(null); reconcileStock().then(setRes); } }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{x.reconTitle}</DialogTitle></DialogHeader>
        {!res ? <p className="text-sm text-muted-foreground">…</p> : (
          <div className="space-y-3 overflow-y-auto">
            <p className="text-xs text-muted-foreground"><span className="num">{res.checked}</span> {x.checked}</p>
            {res.rows.length === 0 ? <p className="text-sm font-medium text-emerald-600">{x.ok}</p> : (
              <div className="surface divide-y divide-border">
                {res.rows.map((r) => (
                  <div key={r.productId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-medium truncate">{r.name}</span>
                    <span className="num text-muted-foreground">{x.displayed} {r.displayed} · {x.ledger} {r.ledger} · {x.diff} <b>{r.diff}</b>{r.chainBreaks ? ` · ${x.breaks} ${r.chainBreaks}` : ""}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">{x.fixHint}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function StockDocsTab({ initialQuery = "" }: { initialQuery?: string }) {
  const { lang } = useLanguage();
  const x = T[lang as keyof typeof T] || T.en;
  const settings = useSettings();
  const [q, setQ] = useState(initialQuery);
  const [recon, setRecon] = useState(false);
  const docs = useLiveQuery(() => db.stockDocs.orderBy("date").reverse().limit(3000).toArray(), []) || [];
  const term = q.trim().toLowerCase();
  const list = term
    ? docs.filter((d) => d.number.toLowerCase().includes(term) || (d.partyName || "").toLowerCase().includes(term) || (d.refNumber || "").toLowerCase().includes(term) || d.items.some((i) => i.productName.toLowerCase().includes(term)))
    : docs;
  const { pageItems, page, totalPages, hasNext, hasPrev, next, prev } = usePagination(list, 50);

  const { target, done } = useOpenParam();
  useEffect(() => {
    if (!target || !settings) return;
    db.stockDocs.where("number").equals(target).first().then((d) => {
      if (d) previewStockDoc(d, settings, docTypeOf(settings.invoiceFormat || "a4"));
      done();
    });
  }, [target, settings]);

  const open = (d: StockDoc, t: DocType) => settings && previewStockDoc(d, settings, t);
  const share = (d: StockDoc, mode: ShareMode) => {
    if (!settings) return;
    const message = stockDocText(d, settings);
    if (mode === "whatsapp-text") return openWhatsAppChat(message);
    openPdfShare({ payload: stockDocPayload(d, settings, "invoice"), message });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBar value={q} onChange={setQ} placeholder={x.search} className="flex-1 min-w-[220px]" />
        <Button variant="secondary" size="lg" onClick={() => setRecon(true)}><Scale className="w-4 h-4" /> {x.recon}</Button>
      </div>
      {pageItems.length === 0 ? <EmptyState icon={FileText} text={x.none} /> : (
        <div className="surface divide-y divide-border overflow-hidden">
          {pageItems.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold"><span className="num">{d.number}</span> · {stockDocKindLabel(d.kind, lang as Lang)}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {fmtDate(d.date)}{d.partyName ? ` · ${d.partyName}` : ""}{d.refNumber ? ` · ${d.refNumber}` : ""} · {d.items.map((i) => `${i.productName}×${i.quantity}`).join(", ")}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {d.total > 0 && <span className="num text-sm font-semibold">{fmtMoney(d.total)}</span>}
                <DocActions onOpen={(t) => open(d, t)} onWhatsApp={(m) => share(d, m)} />
              </div>
            </div>
          ))}
        </div>
      )}
      {totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <Button variant="secondary" size="sm" onClick={prev} disabled={!hasPrev}>←</Button>
          <span className="text-xs text-muted-foreground">Page {page + 1} of {totalPages}</span>
          <Button variant="secondary" size="sm" onClick={next} disabled={!hasNext}>→</Button>
        </div>
      )}
      <ReconcileDialog open={recon} onOpenChange={setRecon} />
    </>
  );
}
