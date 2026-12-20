import { toast } from "sonner";
import type { InvoicePreviewPayload } from "./invoice-preview";
import { getFormatLanguage } from "./format";
import { canShareFiles, isDesktop } from "./platform";

export type PdfShareRequest = {
  payload: InvoicePreviewPayload;
  /** Text that travels with the file. */
  message: string;
};

const TXT = {
  ar: { preparing: "جارٍ تجهيز ملف PDF...", again: "اضغط للمشاركة", ready: "الملف جاهز", saved: "هذا الجهاز لا يدعم المشاركة المباشرة — تم تنزيل ملف PDF", failed: "تعذّر تجهيز الملف", savedDesktop: "تم حفظ ملف PDF — أرسله عبر واتساب أو أي تطبيق" },
  fr: { preparing: "Préparation du PDF...", again: "Appuyez pour partager", ready: "Le fichier est prêt", saved: "Cet appareil ne permet pas le partage direct — le PDF a été téléchargé", failed: "Impossible de préparer le fichier", savedDesktop: "PDF enregistré — envoyez-le par WhatsApp ou une autre application" },
  en: { preparing: "Preparing the PDF...", again: "Tap to share", ready: "File is ready", saved: "Direct sharing is not supported on this device — the PDF was downloaded", failed: "Could not prepare the file", savedDesktop: "PDF saved — send it by WhatsApp or any other app" },
};

type ShareNav = Navigator & { canShare?: (d?: ShareData) => boolean; share?: (d?: ShareData) => Promise<void> };

/**
 * Shares the real PDF through the device's native share sheet (WhatsApp, Telegram,
 * mail… — the user picks). No intermediate window. Where files cannot be shared
 * (most desktop browsers) the PDF is downloaded instead.
 */
export async function openPdfShare(req: PdfShareRequest) {
  const t = TXT[getFormatLanguage() as keyof typeof TXT] || TXT.en;
  const id = toast.loading(t.preparing);
  try {
    const { renderDocumentPdfBlob, downloadBlob } = await import("./doc-pdf");
    const blob = await renderDocumentPdfBlob(req.payload);
    const file = new File([blob], req.payload.filename, { type: "application/pdf" });
    const nav = navigator as ShareNav;
    if (!canShareFiles(file)) {
      const r = await downloadBlob(file, file.name);
      if (r === "cancelled") toast.dismiss(id);
      else toast.message(isDesktop() ? t.savedDesktop : t.saved, { id });
      return;
    }
    const run = () => nav.share!({ files: [file], text: req.message, title: req.payload.title });
    try {
      await run();
      toast.dismiss(id);
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === "AbortError") { toast.dismiss(id); return; }
      // the browser wants a fresh tap after the file was prepared
      toast(t.ready, {
        id,
        duration: 20000,
        action: { label: t.again, onClick: () => { run().catch(() => {}); } },
      });
    }
  } catch {
    toast.error(t.failed, { id });
  }
}
