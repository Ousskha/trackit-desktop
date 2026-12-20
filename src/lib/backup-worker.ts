/**
 * Web Worker for backup serialization.
 *
 * Offloads JSON.stringify + Blob creation from the main thread so the UI
 * never freezes during backup export — even when the payload contains
 * large Base64 product/category images.
 */
self.onmessage = (e: MessageEvent) => {
  const json = JSON.stringify(e.data);
  const blob = new Blob([json], { type: "application/json" });
  // Blobs are structured-cloneable — the underlying data is shared, not copied.
  (self as any).postMessage(blob);
};
