import { buildDocDocument, mountHiddenDocument, settleDocument, foreignObjectCanvas, downloadBlob } from "../doc-pdf";
import { CATALOGUE_CSS, wrapDoc, type CatLang } from "./render";
import { PAGE } from "./model";
import { printWindow } from "../platform";

const pxOfMm = (mm: number) => (mm * 96) / 25.4;
const pagePayload = (html: string, lang: CatLang, title: string) => ({
  title,
  html: wrapDoc(html, lang),
  widthMm: PAGE.w,
  heightMm: PAGE.h,
  filename: "catalogue.pdf",
  dir: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr",
  lang,
  extraCss: `${CATALOGUE_CSS} body{padding:0 !important} html,body{height:${PAGE.h}mm;overflow:hidden}`,
});

/**
 * Real PDF, one rasterised A4 page at a time (3x → ~290 dpi, print quality).
 * Only one page is ever in memory, so very large catalogues stay light.
 */
export async function renderCataloguePdf(
  pages: string[],
  lang: CatLang,
  title: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [PAGE.w, PAGE.h], compress: true });
  pdf.setProperties({ title });
  const wPx = Math.round(pxOfMm(PAGE.w));
  const hPx = Math.round(pxOfMm(PAGE.h));
  for (let i = 0; i < pages.length; i++) {
    const { doc, cleanup } = await mountHiddenDocument(pagePayload(pages[i], lang, title));
    try {
      await settleDocument(doc);
      const canvas = await foreignObjectCanvas(doc, wPx, hPx, 3);
      if (i > 0) pdf.addPage([PAGE.w, PAGE.h], "portrait");
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, PAGE.w, PAGE.h, undefined, "FAST");
    } finally {
      cleanup();
    }
    onProgress?.(i + 1, pages.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return pdf.output("blob");
}

export const saveCataloguePdf = (blob: Blob, filename: string) => downloadBlob(blob, filename);

/** Prints the catalogue (all pages, A4, no margins) through the system print dialog. */
export function printCatalogue(pages: string[], lang: CatLang, title: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;left:-20000px;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none";
    const html = buildDocDocument({
      ...pagePayload(pages.join(""), lang, title),
      heightMm: undefined,
      extraCss: `${CATALOGUE_CSS} body{padding:0 !important} @page{size:A4;margin:0} html,body{width:210mm;height:auto}`,
    });
    iframe.onload = async () => {
      const d = iframe.contentDocument;
      try { await d?.fonts?.ready; } catch { /* fallback fonts */ }
      await Promise.all(Array.from(d?.images || []).map((im) => im.decode().catch(() => {})));
      printWindow(iframe.contentWindow);
      setTimeout(() => { iframe.remove(); resolve(); }, 1500);
    };
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}
