import type { InvoicePreviewPayload } from "./invoice-preview";
import { openExternal, saveFile, type SaveResult } from "./platform";

/**
 * Real PDF generation for saved documents, plus the WhatsApp sharing flow.
 *
 * The PDF is rendered from the very same printable HTML/CSS the preview
 * dialog and the printer use, so what the customer receives is the actual
 * invoice — items, prices, totals, payment method and balance included — in
 * the document's own language and direction.
 */

const ORIGIN = typeof location !== "undefined" ? location.origin : "";
const FONT_FACES = `@font-face{font-family:'Cairo';font-style:normal;font-weight:400;font-display:swap;src:url(${ORIGIN}/fonts/cairo-arabic-400-normal.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:400;font-display:swap;src:url(${ORIGIN}/fonts/cairo-latin-400-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:600;font-display:swap;src:url(${ORIGIN}/fonts/cairo-arabic-600-normal.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:600;font-display:swap;src:url(${ORIGIN}/fonts/cairo-latin-600-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:700;font-display:swap;src:url(${ORIGIN}/fonts/cairo-arabic-700-normal.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:700;font-display:swap;src:url(${ORIGIN}/fonts/cairo-latin-700-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:800;font-display:swap;src:url(${ORIGIN}/fonts/cairo-arabic-800-normal.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC;}
@font-face{font-family:'Cairo';font-style:normal;font-weight:800;font-display:swap;src:url(${ORIGIN}/fonts/cairo-latin-800-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}`;
const sharedFontLink = `<style>${FONT_FACES}</style>`;

const MM_PER_PX = 25.4 / 96;
const pxOfMm = (mm: number) => mm / MM_PER_PX;

export function buildDocDocument(payload: InvoicePreviewPayload): string {
  const dir = payload.dir || "rtl";
  const lang = payload.lang || "ar";
  const widthCss = `${payload.widthMm}mm`;
  const heightCss = payload.heightMm ? `${payload.heightMm}mm` : "auto";
  const pageSize = payload.heightMm
    ? `${payload.widthMm}mm ${payload.heightMm}mm`
    : `${payload.widthMm}mm auto`;
  const pagePadding = payload.widthMm <= 80 ? "3mm" : "12mm";
  const baseInvoiceCss = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html,body { margin:0; padding:0; background:#ffffff !important; color:#111 !important; }
  body { font-family: 'Cairo','Tajawal','Segoe UI',sans-serif; direction: ${dir}; }
  img { max-width: 100%; }
`;
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8">
  <title>${payload.title}</title>
  ${sharedFontLink}
  <style>
    ${baseInvoiceCss}
    @page { size: ${pageSize}; margin: 0; }
  html,body { width: ${widthCss}; min-height: ${heightCss}; overflow:visible; }
    body { padding: ${pagePadding}; }
    ${payload.extraCss || ""}
  </style>
  </head><body><div id="doc-root">${payload.html}</div></body></html>`;
}

/** Mounts the printable document in an offscreen frame (same layout as the preview). */
export function mountHiddenDocument(
  payload: InvoicePreviewPayload,
): Promise<{ doc: Document; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.setAttribute("tabindex", "-1");
    iframe.style.cssText = `position:fixed;top:0;left:-20000px;border:0;pointer-events:none;opacity:0;width:${payload.widthMm}mm;height:1000px;`;
    iframe.onload = () => {
      const doc = iframe.contentDocument;
      if (!doc) {
        iframe.remove();
        reject(new Error("Document frame unavailable"));
        return;
      }
      resolve({ doc, cleanup: () => iframe.remove() });
    };
    iframe.onerror = () => {
      iframe.remove();
      reject(new Error("Document frame failed to load"));
    };
    iframe.srcdoc = buildDocDocument(payload);
    document.body.appendChild(iframe);
  });
}

export async function settleDocument(doc: Document) {
  try {
    await doc.fonts?.ready;
  } catch {
    /* fonts API unavailable — render with the fallback stack */
  }
  const images = Array.from(doc.images);
  await Promise.all(
    images.map(async (image) => {
      if (image.complete) {
        try {
          await image.decode();
        } catch {
          /* already renderable */
        }
        return;
      }
      await new Promise<void>((resolve) => {
        image.addEventListener("load", () => resolve(), { once: true });
        image.addEventListener("error", () => resolve(), { once: true });
      });
    }),
  );
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/* ------------------------------------------------------------------ */
/* Rasterising: the browser's own layout engine (SVG foreignObject)    */
/* gives a PDF identical to the preview; html2canvas is the fallback.  */
/* ------------------------------------------------------------------ */
const FONT_FILES = [400, 600, 700, 800].flatMap((w) => ["arabic", "latin"].map((u) => `cairo-${u}-${w}-normal.woff2`));
let fontDataPromise: Promise<Record<string, string>> | null = null;
function loadFontData() {
  fontDataPromise ||= (async () => {
    const out: Record<string, string> = {};
    await Promise.all(
      FONT_FILES.map(async (f) => {
        const buf = new Uint8Array(await (await fetch(`/fonts/${f}`)).arrayBuffer());
        let bin = "";
        for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
        out[f] = btoa(bin);
      }),
    );
    return out;
  })();
  return fontDataPromise;
}

export async function foreignObjectCanvas(doc: Document, widthPx: number, heightPx: number, scale: number): Promise<HTMLCanvasElement> {
  const fonts = await loadFontData();
  let html = new XMLSerializer().serializeToString(doc.documentElement);
  html = html.replace(/url\([^)]*\/fonts\/([\w-]+\.woff2)\)/g, (_m, f) => `url(data:font/woff2;base64,${fonts[f] || ""})`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}"><foreignObject x="0" y="0" width="${widthPx}" height="${heightPx}">${html}</foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(widthPx * scale);
  canvas.height = Math.round(heightPx * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  canvas.toDataURL("image/png", 0.1); // throws if the canvas got tainted
  return canvas;
}

async function rasterize(doc: Document, body: HTMLElement, widthPx: number, heightPx: number, html2canvas: any): Promise<HTMLCanvasElement> {
  try {
    return await foreignObjectCanvas(doc, widthPx, heightPx, 2);
  } catch {
    return (await html2canvas(body, {
      backgroundColor: "#ffffff",
      scale: 2,
      useCORS: true,
      width: widthPx,
      height: heightPx,
      windowWidth: widthPx,
      windowHeight: heightPx,
      scrollX: 0,
      scrollY: 0,
    })) as HTMLCanvasElement;
  }
}

/**
 * Renders the printable document to a real PDF Blob.
 * Pass `source` to reuse an iframe that already displays the document.
 */

/** "page / total" under the content of a multi-page document (the only live text in an otherwise rasterised PDF). */
function stampPageNumbers(pdf: any, widthMm: number, heightMm: number) {
  const n = pdf.getNumberOfPages();
  if (n < 2) return;
  pdf.setFontSize(7);
  pdf.setTextColor(120, 120, 120);
  for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.text(`${i} / ${n}`, widthMm / 2, heightMm - 3.5, { align: "center" }); }
}
const FOOT_MM = 7;

export async function renderDocumentPdfBlob(
  payload: InvoicePreviewPayload,
  source?: Document,
): Promise<Blob> {
  // heavy libraries load only when a PDF is actually produced (keeps first load fast)
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas")]);
  let mounted: { doc: Document; cleanup: () => void } | null = null;
  const doc = source || (mounted = await mountHiddenDocument(payload)).doc;
  try {
    await settleDocument(doc);
    const body = doc.body;
    const widthMm = payload.widthMm;
    const widthPx = Math.round(pxOfMm(widthMm));
    const heightPx = Math.max(body.scrollHeight, doc.documentElement.scrollHeight);

    if (payload.heightMm && heightPx * 2 > 14000 && doc.querySelector("table tbody")) {
      return await renderLargeDocument({ doc, body, payload, widthPx, heightPx, jsPDF, html2canvas });
    }

    const canvas = await rasterize(doc, body, widthPx, heightPx, html2canvas);

    const pxPerMm = canvas.width / widthMm;

    if (payload.heightMm) {
      // Fixed page height (A4/A5). Cut only between table rows and repeat the
      // table heading, matching Chromium's printed result instead of
      // splitting a row at an arbitrary pixel.
      const pageHeightPx = Math.floor(payload.heightMm * pxPerMm);
      const bodyRect = body.getBoundingClientRect();
      const cssToCanvas = canvas.width / Math.max(1, body.scrollWidth);
      // The document's real height in canvas pixels — never the canvas buffer,
      // which can be taller than the rendered page and would add a blank page.
      // `body` carries a one-page min-height, so its scrollHeight alone makes every short report spill onto a
      // second (blank) page: use the bottom of the real content (+ body bottom padding) when that is smaller.
      const bodyStyle = doc.defaultView?.getComputedStyle(body);
      const realBottom = Array.from(body.children).reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom - bodyRect.top), 0) + (parseFloat(bodyStyle?.paddingBottom || "0") || 0);
      const realPx = realBottom > 0 ? Math.min(heightPx, Math.ceil(realBottom)) : heightPx;
      const contentHeight = Math.min(canvas.height, Math.round(realPx * (canvas.width / widthPx)));
      const rowBottoms = Array.from(doc.querySelectorAll("tbody tr"))
        .map((row) => Math.round((row.getBoundingClientRect().bottom - bodyRect.top) * cssToCanvas))
        .filter((bottom) => bottom > 0 && bottom < contentHeight);
      const tableHead = doc.querySelector("thead");
      const headRect = tableHead?.getBoundingClientRect();
      const headTop = headRect ? Math.max(0, Math.round((headRect.top - bodyRect.top) * cssToCanvas)) : 0;
      const headHeight = headRect ? Math.max(0, Math.round(headRect.height * cssToCanvas)) : 0;
      const ranges: Array<{ start: number; end: number; repeatHead: boolean }> = [];
      // multi-page documents keep a footer strip free for the page number
      const footPx = contentHeight > pageHeightPx ? Math.round(FOOT_MM * pxPerMm) : 0;
      let start = 0;
      while (start < contentHeight - 4) {
        const repeatHead = start > 0 && headHeight > 0;
        const available = pageHeightPx - footPx - (repeatHead ? headHeight : 0);
        const idealEnd = Math.min(contentHeight, start + available);
        const safeBottoms = rowBottoms.filter((bottom) => bottom > start && bottom <= idealEnd);
        // Only move the break up to a table row when the content really
        // overflows the page — otherwise a rounding pixel would cut the page.
        const overflows = contentHeight - idealEnd > 4;
        const end = overflows && safeBottoms.length ? safeBottoms[safeBottoms.length - 1] : idealEnd;
        ranges.push({ start, end: Math.max(start + 1, end), repeatHead });
        start = Math.max(start + 1, end);
      }
      // A page height in whole pixels never matches the document height exactly:
      // drop a trailing sliver so a one-page invoice stays one page.
      while (ranges.length > 1 && ranges[ranges.length - 1].end - ranges[ranges.length - 1].start <= 4) {
        ranges.pop();
      }
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [widthMm, payload.heightMm] });
      for (let i = 0; i < ranges.length; i++) {
        const range = ranges[i];
        const sliceHeight = range.end - range.start;
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = pageHeightPx;
        const ctx = slice.getContext("2d");
        if (!ctx) continue;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, slice.width, slice.height);
        let targetY = 0;
        if (range.repeatHead && headHeight > 0) {
          ctx.drawImage(canvas, 0, headTop, canvas.width, headHeight, 0, 0, canvas.width, headHeight);
          targetY = headHeight;
        }
        ctx.drawImage(canvas, 0, range.start, canvas.width, sliceHeight, 0, targetY, canvas.width, sliceHeight);
        if (i > 0) pdf.addPage([widthMm, payload.heightMm], "portrait");
        pdf.addImage(slice.toDataURL("image/png"), "PNG", 0, 0, widthMm, payload.heightMm, undefined, "MEDIUM");
      }
      stampPageNumbers(pdf, widthMm, payload.heightMm);
      return pdf.output("blob");
    }

    // Continuous roll (thermal) — single page of the exact content height.
    const heightMm = Math.max(40, canvas.height / pxPerMm);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [widthMm, heightMm] });
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, widthMm, heightMm, undefined, "MEDIUM");
    return pdf.output("blob");
  } finally {
    mounted?.cleanup();
  }
}

export function downloadBlob(blob: Blob, filename: string): Promise<SaveResult> {
  return saveFile(blob, filename);
}

/** Opens WhatsApp with a prepared message (used when the PDF goes by download). */
export function openWhatsApp(message: string, phone?: string) {
  const text = encodeURIComponent(message);
  const url = phone
    ? `https://wa.me/${phone.replace(/[^0-9]/g, "")}?text=${text}`
    : `https://wa.me/?text=${text}`;
  return openExternal(url);
}

/**
 * Very long documents (big reports) are rendered page by page: the table rows are
 * measured once, then each page is rendered with only its own rows in the DOM, so
 * the cost of a page does not depend on the size of the whole report.
 */
async function renderLargeDocument(a: {
  doc: Document;
  body: HTMLElement;
  payload: InvoicePreviewPayload;
  widthPx: number;
  heightPx: number;
  jsPDF: any;
  html2canvas: any;
}): Promise<Blob> {
  const { doc, body, payload, widthPx, jsPDF, html2canvas } = a;
  const widthMm = payload.widthMm;
  const heightMm = payload.heightMm as number;
  const pageCss = Math.floor(pxOfMm(heightMm));
  const table = doc.querySelector("table");
  const tbody = table?.querySelector("tbody");
  if (!table || !tbody) throw new Error("Large document needs a table");
  const rows = Array.from(tbody.children) as HTMLElement[];
  const bodyTop = body.getBoundingClientRect().top;
  const bottoms = rows.map((r) => r.getBoundingClientRect().bottom - bodyTop);
  const headH = table.querySelector("thead")?.getBoundingClientRect().height || 0;
  // everything that precedes the table (title, KPIs…) shows on the first page only
  const before: HTMLElement[] = [];
  for (let node: HTMLElement | null = table; node && node !== body; node = node.parentElement) {
    let sib = node.previousElementSibling as HTMLElement | null;
    while (sib) {
      if (sib.tagName !== "STYLE") before.push(sib);
      sib = sib.previousElementSibling as HTMLElement | null;
    }
  }

  // page ranges as row index intervals
  const ranges: Array<[number, number]> = [];
  let from = 0;
  const cs = doc.defaultView?.getComputedStyle(body);
  const padTop = parseFloat(cs?.paddingTop || "0") || 0;
  const padBottom = parseFloat(cs?.paddingBottom || "0") || 0;
  const foot = Math.round(pxOfMm(FOOT_MM));
  let limit = pageCss - padBottom - foot;
  while (from < rows.length) {
    let to = from;
    while (to < rows.length && bottoms[to] <= limit) to++;
    if (to === from) to = from + 1;
    ranges.push([from, to]);
    if (to >= rows.length) break;
    limit = bottoms[to - 1] + (pageCss - headH - padTop - padBottom - foot);
    from = to;
  }

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [widthMm, heightMm] });
  const pageCanvas = document.createElement("canvas");
  for (let i = 0; i < ranges.length; i++) {
    const [f, t] = ranges[i];
    tbody.replaceChildren(...rows.slice(f, t));
    before.forEach((el) => (el.style.display = i === 0 ? "" : "none"));
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    const h = Math.max(1, Math.ceil(Math.max(body.scrollHeight, doc.documentElement.scrollHeight)));
    const shot = await rasterize(doc, body, widthPx, h, html2canvas);
    pageCanvas.width = shot.width;
    pageCanvas.height = Math.round(pageCss * (shot.width / widthPx));
    const ctx = pageCanvas.getContext("2d");
    if (!ctx) continue;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    ctx.drawImage(shot, 0, 0);
    if (i > 0) pdf.addPage([widthMm, heightMm], "portrait");
    pdf.addImage(pageCanvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, widthMm, heightMm, undefined, "FAST");
  }
  stampPageNumbers(pdf, widthMm, heightMm);
  return pdf.output("blob");
}
