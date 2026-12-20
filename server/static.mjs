// Static server for the SPA/desktop build (dist-desktop/client) with history fallback.
// Mirrors what Tauri's asset protocol does, so the desktop bundle can be tested before Tauri exists.
//   npm run build:desktop && PORT=5302 npm run serve:desktop
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../dist-desktop/client", import.meta.url)));
const PORT = Number(process.env.PORT || 5302);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".txt": "text/plain" };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https: data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  let ok = false;
  try { ok = statSync(file).isFile(); } catch {}
  if (!ok) file = join(root, "index.html"); // SPA history fallback
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "content-security-policy": CSP, "x-content-type-options": "nosniff" });
  res.end(readFileSync(file));
}).listen(PORT, "127.0.0.1", () => console.log(`Trackit desktop bundle on http://127.0.0.1:${PORT}`));
