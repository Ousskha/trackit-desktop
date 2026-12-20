// Owner web UI: binds to 127.0.0.1 only; passphrase login; per-session random token; Origin/Host check against CSRF & DNS-rebinding.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));

export function serve(m, port = 5400) {
  let fails = 0, lockUntil = 0;
  const token = crypto.randomBytes(24).toString("hex");
  const hostOk = (h) => h === `127.0.0.1:${port}` || h === `localhost:${port}`;
  const send = (res, code, body, type = "application/json", extra = {}) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'", ...extra }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  const srv = http.createServer(async (req, res) => {
    if (!hostOk(req.headers.host)) return send(res, 403, { error: "bad host" });
    if (req.method === "GET" && req.url === "/") return send(res, 200, fs.readFileSync(path.join(here, "ui.html")), "text/html; charset=utf-8");
    if (req.method !== "POST") return send(res, 404, { error: "not found" });
    const origin = req.headers.origin; if (origin && !hostOk(origin.replace(/^https?:\/\//, ""))) return send(res, 403, { error: "bad origin" });
    const chunks = []; for await (const c of req) { chunks.push(c); if (chunks.length > 200) return send(res, 413, {}); }
    let b = {}; try { b = JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { return send(res, 400, { error: "bad json" }); }
    try {
      if (req.url === "/api/unlock") {
        if (Date.now() < lockUntil) return send(res, 429, { error: "too many attempts, wait " + Math.ceil((lockUntil - Date.now()) / 1000) + "s" });
        try { m.unlock(String(b.passphrase)); fails = 0; } catch (e) { fails++; if (fails >= 5) lockUntil = Date.now() + Math.min(2 ** (fails - 4) * 15000, 900000); throw e; }
        return send(res, 200, { token, pub: m.publicKey });
      }
      if (req.headers["x-token"] !== token || !m.priv) return send(res, 401, { error: "locked" });
      const a = req.url.slice(5);
      const r = {
        customers: () => Object.values(m.load().customers),
        addCustomer: () => m.addCustomer(b),
        list: () => m.list(b),
        issue: () => { const r = m.issue(b); return { license: r.license, file: JSON.stringify(r.doc, null, 2) }; },
        renew: () => fileOf(m.renew(b.licenseId, b.duration)),
        suspend: () => fileOf(m.suspend(b.licenseId)), resume: () => fileOf(m.resume(b.licenseId)), revoke: () => fileOf(m.revoke(b.licenseId)),
        transfer: () => fileOf(m.transfer(b.licenseId, b.from, b.to)), addDevice: () => fileOf(m.addDevice(b.licenseId, b.device)),
        features: () => fileOf(m.setFeatures(b.licenseId, b.features)),
        feed: () => ({ file: JSON.stringify(m.buildFeed(), null, 2) }),
        package: () => ({ b64: m.exportPackage(b.licenseId).toString("base64") }),
        audit: () => ({ verify: m.verifyAudit(), entries: m.readAudit().reverse().slice(0, 300) }),
        doc: () => ({ file: JSON.stringify(m.docFor(b.licenseId), null, 2) }),
        history: () => m.load().licenses[b.licenseId]?.history ?? [],
        lock: () => { m.lock(); return { ok: true }; },
      }[a];
      if (!r) return send(res, 404, { error: "unknown" });
      send(res, 200, r());
    } catch (e) { send(res, 400, { error: e.message }); }
  });
  const fileOf = (r) => ({ license: r.license, file: JSON.stringify(r.doc, null, 2) });
  srv.listen(port, "127.0.0.1", () => console.log(`Trackit MASTER UI: http://127.0.0.1:${port}  (local only; Ctrl+C to stop)`));
  return srv;
}
