/**
 * Tiny event bus: any part of the app can request an invoice preview,
 * and <InvoicePreviewHost/> mounted at the app root will show a modal
 * with a print / download PDF flow.
 */

export type InvoicePreviewPayload = {
  title: string;
  /** Inner HTML (body content) of the printable document. */
  html: string;
  /** Page width in millimeters (80 for thermal, 210 for A4). */
  widthMm: number;
  /** Optional fixed page height in mm — omit for auto height (thermal). */
  heightMm?: number;
  /** Suggested filename when downloading as PDF. */
  filename: string;
  /** Optional extra CSS injected into the printable document. */
  extraCss?: string;
  /** Text direction of the document. */
  dir?: "rtl" | "ltr";
  /** Document language attribute. */
  lang?: string;
  /** Download the PDF straight away (no manual click) and close the preview. */
  autoDownload?: boolean;
};

type Listener = (payload: InvoicePreviewPayload) => void;
const listeners = new Set<Listener>();

let downloadNext = false;
let downloadTimer: ReturnType<typeof setTimeout> | undefined;
/** The next preview that opens is downloaded as a PDF immediately. */
export function requestDownloadNext() {
  downloadNext = true;
  clearTimeout(downloadTimer);
  downloadTimer = setTimeout(() => (downloadNext = false), 8000);
}

/** File name in the document's own language: localized title (letters of any language, digits) + the original date/number suffix. */
export function localizedFilename(title: string, filename: string): string {
  const ext = /\.[A-Za-z0-9]+$/.exec(filename)?.[0] ?? ".pdf";
  const stem = title
    .replace(/[^\p{L}\p{N}._ -]+/gu, " ")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  if (!stem) return filename;
  const date = /\d{4}-\d{2}-\d{2}/.exec(filename)?.[0];
  const base = date && !stem.includes(date) ? `${stem}-${date}` : stem;
  return base + ext;
}

export function showInvoicePreview(payload: InvoicePreviewPayload) {
  const named = { ...payload, filename: localizedFilename(payload.title, payload.filename) };
  const out = downloadNext ? { ...named, autoDownload: true } : named;
  downloadNext = false;
  listeners.forEach((l) => l(out));
}

export function onInvoicePreview(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
