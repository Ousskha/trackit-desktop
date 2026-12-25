/**
 * Product image studio — fully offline.
 *
 * Goal: every product photo ends up as the SAME kind of picture: the product cut out of its
 * background, centred on pure white, filling the same share of a square canvas, at high quality.
 *
 * Two ways to find the product:
 *  1. "plain"  — the photo already has a plain backdrop (studio shot, white wall…). A flood fill from
 *                the borders removes it. Instant, no model, very accurate.
 *  2. "ai"     — busy background. A small bundled U²-Net model (onnxruntime-web, in a worker) finds the
 *                product. Used only when needed, loaded on demand (nothing is loaded at app start).
 *
 * Nothing is trusted blindly: the mask is cleaned, scored (`confidence`), and a second candidate —
 * the ORIGINAL photo centred on white — is always returned so the user can pick in a preview.
 */

export const STUDIO_SIZE = 640; // output canvas (px)
const FILL = 0.84; // share of the canvas the product's longest side occupies — identical for all images
const MAX_SOURCE = 1600; // longest side kept from the uploaded photo
const WORK = 480; // resolution used for masks
const JPEG_QUALITY = 0.9;

export type StudioMethod = "plain" | "ai" | "fit";

export interface StudioResult {
  /** Cut out, centred, white background. Equal to `fit` when no reliable cut-out was possible. */
  smart: string;
  /** The untouched photo, contained and centred on white (same frame, no cut-out). */
  fit: string;
  method: StudioMethod;
  /** 0..1 — how much the cut-out can be trusted. */
  confidence: number;
  /** Which candidate should be pre-selected. */
  recommended: "smart" | "fit";
}

type Stage = "loading" | "analysing" | "ai-model" | "ai-run" | "rendering";

/* ---------------------------------------------------------------------------------- canvas utils */

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

async function loadSource(input: File | string): Promise<HTMLCanvasElement> {
  let blob: Blob;
  if (typeof input === "string") blob = await (await fetch(input)).blob();
  else blob = input;
  let bitmap: ImageBitmap | HTMLImageElement;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" } as ImageBitmapOptions);
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const w = (bitmap as any).width as number;
  const h = (bitmap as any).height as number;
  const scale = Math.min(1, MAX_SOURCE / Math.max(w, h));
  const c = canvas(w * scale, h * scale);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; // transparent PNGs: flatten onto white
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bitmap as CanvasImageSource, 0, 0, c.width, c.height);
  if ("close" in bitmap) (bitmap as ImageBitmap).close();
  return c;
}

/* ----------------------------------------------------------------------------------- mask logic */

interface Mask {
  w: number;
  h: number;
  a: Float32Array; // 0..1 alpha at work resolution
}

function workCopy(src: HTMLCanvasElement) {
  const scale = Math.min(1, WORK / Math.max(src.width, src.height));
  const c = canvas(src.width * scale, src.height * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return { c, data: ctx.getImageData(0, 0, c.width, c.height) };
}

/** Plain-backdrop detection + removal. Returns null when the border is not uniform. */
function plainMask(img: ImageData): { mask: Mask; score: number } | null {
  const { width: w, height: h, data } = img;
  const ring = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  const samples: number[][] = [];
  const push = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    samples.push([data[i], data[i + 1], data[i + 2]]);
  };
  for (let x = 0; x < w; x += 3) {
    for (let r = 0; r < ring; r++) {
      push(x, r);
      push(x, h - 1 - r);
    }
  }
  for (let y = 0; y < h; y += 3) {
    for (let r = 0; r < ring; r++) {
      push(r, y);
      push(w - 1 - r, y);
    }
  }
  const med = [0, 1, 2].map((c) => {
    const v = samples.map((s) => s[c]).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  });
  const dist = (i: number) => {
    const dr = data[i] - med[0];
    const dg = data[i + 1] - med[1];
    const db = data[i + 2] - med[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  const TOL = 34;
  const near = samples.filter((s) => Math.hypot(s[0] - med[0], s[1] - med[1], s[2] - med[2]) < TOL).length / samples.length;
  if (near < 0.93) return null;

  // flood fill from every border pixel that looks like the backdrop
  const bg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qs = 0;
  let qe = 0;
  const seed = (x: number, y: number) => {
    const p = y * w + x;
    if (!bg[p] && dist(p * 4) < TOL) {
      bg[p] = 1;
      queue[qe++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }
  while (qs < qe) {
    const p = queue[qs++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) seedP(p - 1);
    if (x < w - 1) seedP(p + 1);
    if (y > 0) seedP(p - w);
    if (y < h - 1) seedP(p + w);
  }
  function seedP(p: number) {
    if (!bg[p] && dist(p * 4) < TOL) {
      bg[p] = 1;
      queue[qe++] = p;
    }
  }
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = bg[i] ? 0 : 1;
  return { mask: { w, h, a }, score: near };
}

/** Keep the main object(s), drop specks, soften edges. */
function cleanMask(mask: Mask, opts: { erode: boolean }): { mask: Mask; stats: { fg: number; largest: number; border: number; fuzzy: number } } {
  const { w, h } = mask;
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < bin.length; i++) bin[i] = mask.a[i] > 0.5 ? 1 : 0;

  // 3x3 erosion (removes dark halos of busy backgrounds)
  let cur = bin;
  if (opts.erode) {
    const e = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (cur[p] && cur[p - 1] && cur[p + 1] && cur[p - w] && cur[p + w]) e[p] = 1;
      }
    }
    cur = e;
  }

  // connected components → keep the large ones
  const label = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack = new Int32Array(w * h);
  let next = 1;
  for (let i = 0; i < cur.length; i++) {
    if (!cur[i] || label[i]) continue;
    let sp = 0;
    let size = 0;
    stack[sp++] = i;
    label[i] = next;
    while (sp) {
      const p = stack[--sp];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      const tryN = (q: number) => {
        if (cur[q] && !label[q]) {
          label[q] = next;
          stack[sp++] = q;
        }
      };
      if (x > 0) tryN(p - 1);
      if (x < w - 1) tryN(p + 1);
      if (y > 0) tryN(p - w);
      if (y < h - 1) tryN(p + w);
    }
    sizes.push(size);
    next++;
  }
  const largest = Math.max(0, ...sizes);
  const keep = sizes.map((s) => s > 0 && s >= largest * 0.12);
  const clean = new Uint8Array(w * h);
  let fg = 0;
  for (let i = 0; i < clean.length; i++) {
    if (label[i] && keep[label[i]]) {
      clean[i] = 1;
      fg++;
    }
  }

  // fill small enclosed holes (labels, reflections) — flood the outside, whatever is left inside is product
  const outside = new Uint8Array(w * h);
  let sp = 0;
  const pushOut = (p: number) => {
    if (!clean[p] && !outside[p]) {
      outside[p] = 1;
      stack[sp++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    pushOut(x);
    pushOut((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    pushOut(y * w);
    pushOut(y * w + w - 1);
  }
  while (sp) {
    const p = stack[--sp];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) pushOut(p - 1);
    if (x < w - 1) pushOut(p + 1);
    if (y > 0) pushOut(p - w);
    if (y < h - 1) pushOut(p + w);
  }
  // Only fill holes that are small relative to the object (a mug handle must stay open).
  const holeLabel = new Int32Array(w * h);
  let holeId = 1;
  const holes: { size: number }[] = [{ size: 0 }];
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] || outside[i] || holeLabel[i]) continue;
    let size = 0;
    sp = 0;
    stack[sp++] = i;
    holeLabel[i] = holeId;
    while (sp) {
      const p = stack[--sp];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      const tryN = (q: number) => {
        if (!clean[q] && !outside[q] && !holeLabel[q]) {
          holeLabel[q] = holeId;
          stack[sp++] = q;
        }
      };
      if (x > 0) tryN(p - 1);
      if (x < w - 1) tryN(p + 1);
      if (y > 0) tryN(p - w);
      if (y < h - 1) tryN(p + w);
    }
    holes.push({ size });
    holeId++;
  }
  for (let i = 0; i < clean.length; i++) {
    if (holeLabel[i] && holes[holeLabel[i]].size < fg * 0.02) clean[i] = 1;
  }

  // soft edge: 3x3 box blur of the binary mask
  const a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          s += clean[yy * w + xx];
          n++;
        }
      }
      a[y * w + x] = s / n;
    }
  }

  // statistics for the confidence score
  let borderHits = 0;
  let borderTotal = 0;
  for (let x = 0; x < w; x++) {
    borderTotal += 2;
    borderHits += clean[x] + clean[(h - 1) * w + x];
  }
  for (let y = 0; y < h; y++) {
    borderTotal += 2;
    borderHits += clean[y * w] + clean[y * w + w - 1];
  }
  let fuzzy = 0;
  for (let i = 0; i < mask.a.length; i++) if (mask.a[i] > 0.25 && mask.a[i] < 0.75) fuzzy++;
  return {
    mask: { w, h, a },
    stats: { fg: fg / (w * h), largest: fg ? largest / fg : 0, border: borderHits / borderTotal, fuzzy: fuzzy / Math.max(1, fg) },
  };
}

function scoreMask(stats: { fg: number; largest: number; border: number; fuzzy: number }, method: StudioMethod, base: number) {
  let c = base;
  if (stats.fg < 0.03 || stats.fg > 0.96) c = Math.min(c, 0.15);
  else if (stats.fg < 0.06 || stats.fg > 0.9) c -= 0.25;
  if (stats.largest < 0.75) c -= 0.15; // product split into many pieces
  if (stats.border > 0.5) c -= 0.3; // object swallows the frame
  else if (stats.border > 0.25) c -= 0.12;
  if (method === "ai" && stats.fuzzy > 0.45) c -= 0.2; // model unsure
  return Math.max(0, Math.min(1, c));
}

/* --------------------------------------------------------------------------------------- AI part */

let worker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./cutout-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data);
      else p.reject(new Error(e.data.error || "cutout_failed"));
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || "worker_error"));
      pending.clear();
      disposeCutout();
    };
  }
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(disposeCutout, 180_000); // free ~150 MB of RAM when not in use
  return worker;
}

/** Release the model's memory (important on 2 GB machines). */
export function disposeCutout() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  worker?.terminate();
  worker = null;
}

function callWorker(payload: any, transfer: Transferable[] = []): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, ...payload }, transfer);
  });
}

/** Load the model in the background (e.g. when the product dialog opens). */
export function warmupCutout() {
  try { callWorker({ type: "warmup" }).catch(() => {}); } catch { /* ignore */ }
}

async function aiMask(src: HTMLCanvasElement, w: number, h: number): Promise<Mask> {
  const small = canvas(320, 320);
  const sctx = small.getContext("2d", { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(src, 0, 0, 320, 320);
  const rgba = sctx.getImageData(0, 0, 320, 320).data;
  const res = await callWorker({ type: "run", rgba }, [rgba.buffer]);
  const raw: Uint8ClampedArray = res.mask;
  // upsample 320² -> work size (bilinear through a canvas keeps edges smooth)
  const mc = canvas(320, 320);
  const mctx = mc.getContext("2d")!;
  const id = mctx.createImageData(320, 320);
  for (let i = 0; i < 320 * 320; i++) {
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = raw[i];
    id.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(id, 0, 0);
  const up = canvas(w, h);
  const uctx = up.getContext("2d", { willReadFrequently: true })!;
  uctx.imageSmoothingQuality = "high";
  uctx.drawImage(mc, 0, 0, w, h);
  const d = uctx.getImageData(0, 0, w, h).data;
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) {
    const m = d[i * 4] / 255;
    const t = Math.min(1, Math.max(0, (m - 0.3) / 0.4)); // sharpen the soft model output
    a[i] = t * t * (3 - 2 * t);
  }
  return { w, h, a };
}

/* ------------------------------------------------------------------------------------- rendering */

function bounds(mask: Mask) {
  let x0 = mask.w;
  let y0 = mask.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < mask.h; y++) {
    for (let x = 0; x < mask.w; x++) {
      if (mask.a[y * mask.w + x] > 0.5) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

function toWhiteJpeg(layer: HTMLCanvasElement) {
  const out = canvas(STUDIO_SIZE, STUDIO_SIZE);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(layer, 0, 0);
  return out.toDataURL("image/jpeg", JPEG_QUALITY);
}

/** Product cut-out: same share of the frame for every photo, centred on its bounding box. */
function renderSmart(src: HTMLCanvasElement, mask: Mask): string | null {
  const b = bounds(mask);
  if (!b) return null;
  const sx = src.width / mask.w;
  const sy = src.height / mask.h;
  const bw = (b.x1 - b.x0) * sx;
  const bh = (b.y1 - b.y0) * sy;
  const cx = ((b.x0 + b.x1) / 2) * sx;
  const cy = ((b.y0 + b.y1) / 2) * sy;
  const scale = Math.min((STUDIO_SIZE * FILL) / Math.max(bw, bh), 3); // never blow tiny photos up more than 3×
  const dw = src.width * scale;
  const dh = src.height * scale;
  const dx = STUDIO_SIZE / 2 - cx * scale;
  const dy = STUDIO_SIZE / 2 - cy * scale;

  const fg = canvas(STUDIO_SIZE, STUDIO_SIZE);
  const fctx = fg.getContext("2d")!;
  fctx.imageSmoothingEnabled = true;
  fctx.imageSmoothingQuality = "high";
  fctx.drawImage(src, dx, dy, dw, dh);

  const mc = canvas(mask.w, mask.h);
  const mctx = mc.getContext("2d")!;
  const id = mctx.createImageData(mask.w, mask.h);
  for (let i = 0; i < mask.a.length; i++) id.data[i * 4 + 3] = Math.round(mask.a[i] * 255);
  mctx.putImageData(id, 0, 0);
  const layer = canvas(STUDIO_SIZE, STUDIO_SIZE);
  const lctx = layer.getContext("2d")!;
  lctx.imageSmoothingEnabled = true;
  lctx.imageSmoothingQuality = "high";
  lctx.drawImage(mc, dx, dy, dw, dh);

  fctx.globalCompositeOperation = "destination-in";
  fctx.drawImage(layer, 0, 0);
  return toWhiteJpeg(fg);
}

/** Original photo, whole, centred on white (same frame, no cut-out). */
function renderFit(src: HTMLCanvasElement): string {
  const scale = Math.min((STUDIO_SIZE * 0.94) / src.width, (STUDIO_SIZE * 0.94) / src.height, 3);
  const w = src.width * scale;
  const h = src.height * scale;
  const layer = canvas(STUDIO_SIZE, STUDIO_SIZE);
  const ctx = layer.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, (STUDIO_SIZE - w) / 2, (STUDIO_SIZE - h) / 2, w, h);
  return toWhiteJpeg(layer);
}

/* ---------------------------------------------------------------------------------------- public */

export async function studioProcess(input: File | string, onStage?: (stage: Stage) => void): Promise<StudioResult> {
  const dbg = typeof localStorage !== "undefined" && localStorage.getItem("trackit-debug-studio") === "1";
  const t0 = performance.now();
  const mark = (label: string) => { if (dbg) console.log(`[studio] ${label} +${Math.round(performance.now() - t0)}ms`); };
  const wrap = onStage;
  onStage = (st) => { mark(`stage ${st}`); wrap?.(st); };
  onStage?.("loading");
  const src = await loadSource(input);
  mark("source loaded");
  const fit = renderFit(src);
  mark("fit rendered");
  onStage?.("analysing");
  const { c: workCanvas, data } = workCopy(src);

  // 1) plain backdrop?
  let mask: Mask | null = null;
  let method: StudioMethod = "fit";
  let confidence = 0;
  const plain = plainMask(data);
  if (plain) {
    const cleaned = cleanMask(plain.mask, { erode: false });
    const c = scoreMask(cleaned.stats, "plain", 0.95);
    if (c >= 0.6) {
      mask = cleaned.mask;
      method = "plain";
      confidence = c;
    }
  }

  // 2) busy backdrop → AI cut-out
  if (!mask) {
    try {
      onStage?.("ai-model");
      const raw = await aiMask(workCanvas, data.width, data.height);
      onStage?.("ai-run");
      const cleaned = cleanMask(raw, { erode: true });
      const c = scoreMask(cleaned.stats, "ai", 0.9);
      mask = cleaned.mask;
      method = "ai";
      confidence = c;
    } catch (err) {
      console.warn("[studio] cutout unavailable", err);
      mask = null; // model unavailable: keep the original photo, centred
    }
  }

  mark("mask ready");
  onStage?.("rendering");
  let smart: string | null = mask && confidence > 0 ? renderSmart(src, mask) : null;
  mark("smart rendered");
  if (!smart || confidence < 0.55) {
    // not reliable enough: the safe answer is the whole photo, centred on white
    return { smart: smart || fit, fit, method: smart ? method : "fit", confidence: smart ? confidence : 0, recommended: "fit" };
  }
  return { smart, fit, method, confidence, recommended: "smart" };
}
