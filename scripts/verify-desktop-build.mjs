// Sanity checks on dist-desktop/client (run after `npm run build:desktop`). Exit code 1 on failure.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve("dist-desktop", "client");
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
if (!fs.existsSync(path.join(root, "index.html"))) fail("index.html missing");
const html = fs.existsSync(path.join(root, "index.html")) ? fs.readFileSync(path.join(root, "index.html"), "utf8") : "";
if (!/<script[^>]+src="\/assets\/[^"]+\.js"/.test(html) && !/type="module"/.test(html)) fail("no entry script in index.html");
if (/https?:\/\/(?!www\.w3\.org)[a-z0-9.-]+\.[a-z]{2,}/i.test(html.replace(/<(meta|link)[^>]*>/g, ""))) console.warn("WARN: external URL text found in index.html");
let files = 0, maps = 0, owner = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; if (e.name.endsWith(".map")) maps++; if (/\.(js|html|css)$/.test(e.name) && /owner-key\.enc|TRACKIT_MASTER|scryptSync|createCipheriv/.test(fs.readFileSync(p, "utf8"))) owner++; } } };
walk(root);
if (maps) fail(maps + " sourcemap file(s) in bundle");
if (owner) fail("owner/master code found in client bundle");
const kind = process.env.TRACKIT_BUILD_KIND || "release";
const allJs = []; const collect = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) collect(p); else if (p.endsWith(".js")) allJs.push(p); } };
collect(root);
const bundleText = allJs.map((f) => fs.readFileSync(f, "utf8")).join("\n");
if (/VITE_TRACKIT_ENFORCE/.test(bundleText)) fail("legacy enforcement override found in bundle");
if (kind === "release") {
  const pk = process.env.VITE_TRACKIT_PUBKEY || process.env.TRACKIT_PUBKEY || "";
  if (!/^[0-9a-fA-F]{64}$/.test(pk)) fail("release bundle verified without a TRACKIT public key in the environment");
}
console.log("build kind:", kind);
console.log(process.exitCode ? "verify: FAILED" : `verify: OK (${files} files)`);
