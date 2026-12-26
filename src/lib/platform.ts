/**
 * Platform layer: one place for everything that differs between the web build and the
 * Windows desktop (Tauri 2) build. Pages never talk to Tauri directly — they call these
 * helpers, which fall back to the standard browser behaviour on the web.
 *
 * Tauri modules are imported lazily, so the web bundle never loads them.
 */

type Win = Window & { __TAURI_INTERNALS__?: unknown };

/** True when running inside the Tauri desktop shell. */
export const isDesktop = (): boolean => typeof window !== "undefined" && !!(window as Win).__TAURI_INTERNALS__;

const L = {
  ar: { ok: "موافق", cancel: "إلغاء", save: "حفظ الملف" },
  fr: { ok: "OK", cancel: "Annuler", save: "Enregistrer le fichier" },
  en: { ok: "OK", cancel: "Cancel", save: "Save file" },
};
function labels() {
  let lang = "ar";
  try { lang = document.documentElement.lang || "ar"; } catch { /* ssr */ }
  return L[(lang.slice(0, 2) as keyof typeof L)] || L.en;
}

/** Yes/no confirmation. Native Tauri dialog on desktop, window.confirm on the web. */
export async function confirmAction(message: string): Promise<boolean> {
  if (isDesktop()) {
    try {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      const l = labels();
      return await ask(message, { title: "Trackit", kind: "warning", okLabel: l.ok, cancelLabel: l.cancel });
    } catch {
      /* fall through to the browser dialog */
    }
  }
  return window.confirm(message);
}

export type SaveResult = "saved" | "cancelled";

function asciiFilename(filename: string): string {
  const ext = /\.[A-Za-z0-9]+$/.exec(filename)?.[0] ?? ".pdf";
  const tail = filename.replace(ext, "").replace(/[^\x20-\x7e]+/g, " ").trim().replace(/\s+/g, "-").replace(/^-+|-+$/g, "");
  return `document${tail ? "-" + tail : ""}${ext}`;
}

function webDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Saves a file for the user. Web: normal browser download. Desktop: a native "Save as"
 * dialog, then the bytes are written to the chosen path.
 */
export async function saveFile(blob: Blob, filename: string): Promise<SaveResult> {
  if (isDesktop()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const ext = filename.includes(".") ? filename.split(".").pop()! : "";
    const path = await save({
      title: labels().save,
      defaultPath: filename,
      filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined,
    });
    if (!path) return "cancelled";
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return "saved";
  }
  // Headless Chromium (and some embedded browsers) drop a non-ASCII `download` name entirely
  // ("download", no extension), so the browser build falls back to an ASCII-safe name.
  // The desktop app keeps the localized name (native save dialog).
  webDownload(blob, /^[\x20-\x7e]+$/.test(filename) ? filename : asciiFilename(filename));
  return "saved";
}

/** Opens a URL in the user's default browser/app (WhatsApp links etc.). */
export async function openExternal(url: string): Promise<void> {
  if (isDesktop()) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return;
  }
  window.open(url, "_blank");
}

/** Prints a window (the invoice preview iframe) with the system print dialog. */
export function printWindow(win: Window | null | undefined): void {
  if (!win) return;
  try {
    win.focus();
    win.print();
  } catch {
    /* printing unavailable */
  }
}

/** Whether the OS share sheet with files is available (web on phones). Never on desktop. */
export function canShareFiles(file: File): boolean {
  if (isDesktop()) return false;
  const nav = navigator as Navigator & { canShare?: (d?: ShareData) => boolean; share?: (d?: ShareData) => Promise<void> };
  try {
    return typeof nav.share === "function" && !!nav.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}
