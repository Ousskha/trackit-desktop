/**
 * Navigation safety net.
 *  - A click on a link that leaves the app (http/https to another origin, mailto:, file:…)
 *    is never followed by the webview itself: in the desktop app that would replace the
 *    UI with a browser-like page. WhatsApp links are opened on purpose through
 *    openExternal(); anything else external is blocked and logged.
 *  - Uncaught errors / rejected promises are written to a small local ring buffer
 *    (localStorage "trackit-error-log") so a "weird page" can be diagnosed afterwards.
 */
const KEY = "trackit-error-log";
const MAX = 100;

export function logAppError(kind: string, message: string, extra?: string) {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    list.push({ t: Date.now(), kind, message: String(message).slice(0, 500), extra: extra?.slice(0, 500), path: location.pathname + location.search });
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch { /* storage unavailable */ }
}

export function readErrorLog(): { t: number; kind: string; message: string; extra?: string; path: string }[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}

let installed = false;
export function installNavGuard() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a) return;
    const href = a.getAttribute("href") || "";
    if (href.startsWith("#") || href.startsWith("/") || href.startsWith("?") || href.startsWith("blob:") || href.startsWith("data:")) return;
    let url: URL;
    try { url = new URL(href, location.href); } catch { return; }
    if (url.origin === location.origin) return;
    e.preventDefault();
    logAppError("blocked-external-link", url.href);
    import("./platform").then((p) => /^https?:$/.test(url.protocol) && a.dataset.external === "true" ? p.openExternal(url.href) : undefined);
  }, true);
  window.addEventListener("error", (e) => logAppError("error", e.message, e.filename ? `${e.filename}:${e.lineno}` : undefined));
  window.addEventListener("unhandledrejection", (e) => logAppError("rejection", String((e.reason && (e.reason.message || e.reason)) || "unknown")));
}
