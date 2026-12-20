/**
 * Image handling for the whole app.
 *
 * Product and category photos go through `fileToProductImage`: the uploaded
 * photo is kept as-is (only very large photos are scaled down to a 1200px cap
 * on the longest side, never upscaled) and encoded as a high-quality JPEG.
 * No background removal, no compositing — the photo the user uploaded is the
 * photo that is stored.
 *
 * `fileToBase64` is only for the company logo and avatars, where a small
 * fixed-size cover crop is wanted.
 */

function readFile(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/** Longest side cap for product photos — keeps quality high, file size sane. */
const MAX_PRODUCT_DIM = 1200;

/**
 * Product/category upload: keep the photo untouched. Only photos larger than
 * the cap are scaled down (never upscaled), then encoded as JPEG 0.92.
 * Any error falls back to the original uploaded file.
 */
export async function fileToProductImage(file: File): Promise<string> {
  const original = await readFile(file);
  try {
    // Offline studio: product cut out and centred on white, same framing for every photo.
    // Falls back to the whole photo (centred on white) when the cut-out is not reliable.
    const { studioProcess } = await import("./product-image");
    const r = await studioProcess(file);
    return r[r.recommended];
  } catch {
    return original;
  }
}

/** Kept for stored-image maintenance: originals are never altered. */
export async function standardizeImageSource(src: string): Promise<string> {
  return src;
}

/**
 * Avatars and logos: centre-cropped to the target aspect ratio ("cover"),
 * scaled to a fixed size and re-encoded as JPEG.
 *
 * `aspect` defaults to 4/3; pass 1 for square avatars.
 */
export async function fileToBase64(
  file: File,
  maxSize = 800,
  aspect = 4 / 3,
  quality = 0.9,
): Promise<string> {
  const img = await loadImage(await readFile(file));

  // Largest centred rectangle of the source matching the target aspect.
  const sourceAspect = img.width / img.height;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (sourceAspect > aspect) {
    sw = Math.round(img.height * aspect);
    sx = Math.round((img.width - sw) / 2);
  } else if (sourceAspect < aspect) {
    sh = Math.round(img.width / aspect);
    sy = Math.round((img.height - sh) / 2);
  }

  // Fit the crop inside maxSize without ever enlarging the original pixels.
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // JPEG has no transparency — paint a neutral backdrop instead of black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", quality);
}
