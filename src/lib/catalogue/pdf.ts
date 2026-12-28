import { buildDocDocument, mountHiddenDocument, settleDocument, foreignObjectCanvas, downloadBlob } from "../doc-pdf";
import { catalogueCss, wrapDoc, type CatLang } from "./render";
import type { Geo } from "./model";
import { printWindow } from "../platform";

const pxOfMm = (mm: number) => (mm * 96) / 25.4;
const pagePayload = (html: string, lang: CatLang, title: string, g: Geo, theme: "orange" | "classic") => ({
  title,
  html: wrapDoc(html, lang),
  widthMm: g.w,
  heightMm: g.h,
  filename: "catalogue.pdf",
  dir: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr",
  lang,
  extraCss: `${catalogueCss(g, theme)} body{padding:0 !important} html,body{height:${g.h}mm;overflow:hidden}`,
});

/**
 * Real PDF, one rasterised A4 page at a time (2.5x → ~240 dpi, print quality).
 * Only one page is ever in memory, so very large catalogues stay light.
 */
export async function renderCataloguePdf(
  pages: string[],
  lang: CatLang,
  title: string,
  g: Geo,
  theme: "orange" | "classic",
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: g.w > g.h ? "landscape" : "portrait", unit: "mm", format: [g.w, g.h], compress: true });
  pdf.setProperties({ title });
  const wPx = Math.round(pxOfMm(g.w));
  const hPx = Math.round(pxOfMm(g.h));
  for (let i = 0; i < pages.length; i++) {
    const { doc, cleanup } = await mountHiddenDocument(pagePayload(pages[i], lang, title, g, theme));
    try {
      await settleDocument(doc);
      const canvas = await foreignObjectCanvas(doc, wPx, hPx, 2.5);
      if (i > 0) pdf.addPage([g.w, g.h], g.w > g.h ? "landscape" : "portrait");
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.85), "JPEG", 0, 0, g.w, g.h, undefined, "FAST");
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
export function printCatalogue(pages: string[], lang: CatLang, title: string, g: Geo, theme: "orange" | "classic"): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = `position:fixed;left:-20000px;top:0;width:${g.w}mm;height:${g.h}mm;border:0;opacity:0;pointer-events:none`;
    const html = buildDocDocument({
      ...pagePayload(pages.join(""), lang, title, g, theme),
      heightMm: undefined,
      extraCss: `${catalogueCss(g, theme)} body{padding:0 !important} @page{size:${g.w}mm ${g.h}mm;margin:0} html,body{width:${g.w}mm;height:auto}`,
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
