import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Receipt, FileText, ScrollText, Printer, MessageCircle, Download, Share2, FileDown } from "lucide-react";
import type { DocType } from "@/lib/invoice";
import { requestDownloadNext } from "@/lib/invoice-preview";
import { useLanguage } from "@/components/LanguageProvider";

export type ShareMode = "pdf" | "whatsapp-text";

const TXT = {
  ar: { download: "تنزيل", share: "مشاركة", pdf: "مشاركة ملف PDF", waText: "واتساب (رسالة نصية)" },
  fr: { download: "Télécharger", share: "Partager", pdf: "Partager le fichier PDF", waText: "WhatsApp (message texte)" },
  en: { download: "Download", share: "Share", pdf: "Share PDF file", waText: "WhatsApp (text message)" },
};

function DocTypeItems({ onPick }: { onPick: (d: DocType) => void }) {
  const { t } = useLanguage();
  return (
    <>
      <DropdownMenuItem onClick={() => onPick("ticket")}><Receipt className="w-4 h-4 me-2" /> {t("ticket")}</DropdownMenuItem>
      <DropdownMenuItem onClick={() => onPick("invoice")}><FileText className="w-4 h-4 me-2" /> {t("invoice")}</DropdownMenuItem>
      <DropdownMenuItem onClick={() => onPick("a5")}><ScrollText className="w-4 h-4 me-2" /> A5</DropdownMenuItem>
      <DropdownMenuItem onClick={() => onPick("receipt55")}><Printer className="w-4 h-4 me-2" /> 55mm</DropdownMenuItem>
    </>
  );
}

/**
 * Row actions for a saved document: Download (PDF), Print, and Share.
 * Download and Print pick the format (ticket / invoice / A5 / 55mm).
 */
export default function DocActions({
  onOpen,
  onWhatsApp,
  size = "sm",
}: {
  onOpen: (docType: DocType) => void;
  onWhatsApp?: (mode: ShareMode) => void;
  size?: "sm" | "default";
}) {
  const { t, lang } = useLanguage();
  const x = TXT[lang as keyof typeof TXT] || TXT.en;
  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size={size} className="gap-1" aria-label={x.download} title={x.download}>
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{x.download}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DocTypeItems onPick={(d) => { requestDownloadNext(); onOpen(d); }} />
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size={size} className="gap-1" aria-label={t("print")} title={t("print")}>
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{t("print")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DocTypeItems onPick={onOpen} />
        </DropdownMenuContent>
      </DropdownMenu>

      {onWhatsApp && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size={size} className="gap-1" aria-label={x.share} title={x.share}>
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{x.share}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => onWhatsApp("pdf")}><FileDown className="w-4 h-4 me-2" /> {x.pdf}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onWhatsApp("whatsapp-text")}><MessageCircle className="w-4 h-4 me-2" /> {x.waText}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
