import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, Download, X } from "lucide-react";
import { onInvoicePreview, type InvoicePreviewPayload } from "@/lib/invoice-preview";
import { toast } from "sonner";
import { printWindow } from "@/lib/platform";
import { buildDocDocument, downloadBlob, renderDocumentPdfBlob } from "@/lib/doc-pdf";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/invoice-preview-host";

export default function InvoicePreviewHost() {
  const { t } = useT(dict);
  const [payload, setPayload] = useState<InvoicePreviewPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const off = onInvoicePreview((p) => {
      setReady(false);
      setPayload(p);
    });
    return () => { off(); };
  }, []);

  const doPrint = () => {
    printWindow(iframeRef.current?.contentWindow);
  };

  /**
   * Renders exactly what the print preview shows: the whole <body> (including
   * its page padding) at the real page width, then paginates for fixed-height
   * formats (A4) so the PDF matches the printed output 1:1.
   */
  const doDownload = async () => {
    const doc = iframeRef.current?.contentDocument;
    if (!payload || !doc) return;
    setBusy(true);
    try {
      const blob = await renderDocumentPdfBlob(payload, doc);
      await downloadBlob(blob, payload.filename);
    } catch (e) {
      toast.error((e as Error)?.message || "Error");
    } finally {
      setBusy(false);
    }
  };

  const close = () => setPayload(null);

  useEffect(() => {
    if (!ready || !payload?.autoDownload) return;
    let live = true;
    (async () => {
      await doDownload();
      if (live) setPayload(null);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, payload]);

  return (
    <Dialog open={!!payload} onOpenChange={(o) => !o && close()}>
      <DialogContent className="h-[calc(100dvh-2rem)] max-w-5xl p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-3 sm:p-4 border-b border-border pe-10 sm:pe-12">
          <DialogTitle className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pe-7 sm:pe-0">
            <span className="truncate">{payload?.title || t("previewFallbackTitle")}</span>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 sm:flex sm:items-center shrink-0 w-full sm:w-auto">
              <Button variant="hero" size="sm" className="min-w-0" onClick={doDownload} disabled={busy || !ready}>
                <Download className="w-4 h-4" /> {busy ? "..." : t("downloadPdf")}
              </Button>
              <Button variant="secondary" size="sm" className="min-w-0" onClick={doPrint} disabled={busy || !ready}>
                <Printer className="w-4 h-4" /> {t("print")}
              </Button>
              <Button variant="ghost" size="icon" onClick={close}>
                <X className="w-4 h-4" />
              </Button>
            </div>
          </DialogTitle>
        </DialogHeader>
        <div
          className={`relative flex min-h-0 flex-1 justify-center overflow-hidden bg-muted p-2 sm:p-4 ${payload?.autoDownload ? "opacity-0" : ""}`}
        >
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              {t("preparingPreview")}
            </div>
          )}
          {payload && (
            <iframe
              ref={iframeRef}
              title="invoice-preview"
              srcDoc={buildDocDocument(payload)}
              onLoad={() => setReady(true)}
              className="shadow-2xl shrink-0"
              style={{
                background: "#ffffff",
                width: `${payload.widthMm}mm`,
                maxWidth: "100%",
                height: "100%",
                minHeight: 0,
                border: 0,
                opacity: ready ? 1 : 0,
                transition: "opacity .15s",
              }}
            />
          )}
        </div>

      </DialogContent>
    </Dialog>
  );
}
