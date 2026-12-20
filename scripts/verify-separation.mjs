// Verifies Trackit Client and Trackit Master stay separate. Exit 1 on any violation.
// usage: node scripts/verify-separation.mjs [path-to-client-binary]
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process";
let bad = 0; const ok = (m) => console.log("OK   " + m), no = (m) => { bad++; console.log("FAIL " + m); };
const read = (p) => fs.readFileSync(p, "utf8");
const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? (e.name !== "node_modules" && e.name !== "target" && walk(p, out)) : out.push(p); } return out; };

// 1. Cargo dependency graph of the Client has no Master crate
const tree = execSync("cargo tree -p trackit --prefix none", { encoding: "utf8" });
/trackit-master/.test(tree) ? no("Client dependency tree contains a Master crate") : ok("Client Cargo dependency tree has no Master crate");
const licTree = execSync("cargo tree -p trackit-license --prefix none", { encoding: "utf8" });
/trackit-master|argon2/.test(licTree) ? no("trackit-license (linked into Client) depends on Master code / password KDF") : ok("trackit-license (linked into Client) is verify-only: no Master crate, no password KDF");
const src = walk("crates/trackit-license/src").map(read).join("\n");
/SigningKey|Signer\b|sign\(/.test(src) ? no("signing API referenced in trackit-license") : ok("no signing API anywhere in trackit-license");

// 2. Client web sources never import Master code
const imp = walk("src").filter((f) => /\.(ts|tsx|js|jsx|mjs)$/.test(f)).filter((f) => /from\s+["'][^"']*(master-app|\/master\/|trackit-master)/.test(read(f)));
imp.length ? no("Client sources import Master code: " + imp.join(", ")) : ok("Client sources import nothing from Master");

// 3. Built Client artefacts hold no owner-side strings
const OWNER = ["owner-key.v2", "owner-key.enc", "trackit-master-audit", "trackit-master-key", "tkmbackup", "TRACKIT_E2E_OUT", "TRACKIT_MASTER_DIR", "scryptSync", "createCipheriv", "export_backup", "Owner password"];
const targets = [];
if (fs.existsSync("dist-desktop/client")) targets.push(...walk("dist-desktop/client"));
const bin = process.argv[2]; if (bin && fs.existsSync(bin)) targets.push(bin);
if (!targets.length) no("no Client artefacts found to scan (build first)");
for (const f of targets) { const t = fs.readFileSync(f).toString("latin1"); const hit = OWNER.filter((s) => t.includes(s)); hit.length ? no(`${f} contains owner-side strings: ${hit.join(", ")}`) : null; }
if (targets.length && !bad) ok(`scanned ${targets.length} Client artefact(s): no owner-side strings`);

// 4. Separate identities and minimal Master capabilities
const cc = JSON.parse(read("src-tauri/tauri.conf.json")), mc = JSON.parse(read("master-app/src-tauri/tauri.conf.json"));
cc.identifier !== mc.identifier && cc.productName !== mc.productName ? ok(`separate identities: ${cc.identifier} / ${mc.identifier}`) : no("Client and Master share identifier or product name");
const caps = JSON.parse(read("master-app/src-tauri/capabilities/default.json")).permissions.map((p) => (typeof p === "string" ? p : p.identifier));
caps.some((p) => /^(fs|shell|opener|http)/.test(p)) ? no("Master web view has fs/shell/opener/http permissions: " + caps) : ok("Master web view has no fs/shell/opener/http permission (" + caps.join(",") + ")");
const clientCaps = read("src-tauri/capabilities/default.json");
/master/i.test(clientCaps) ? no("Client capabilities mention Master") : ok("Client capabilities unrelated to Master");

// 5. Master test hooks exist only under cfg(debug_assertions)
const ml = read("master-app/src-tauri/src/lib.rs").split("\n");
let leak = 0;
ml.forEach((l, i) => { if (!/^\s*\/\//.test(l) && /TRACKIT_E2E_(OUT|IN)|"TRACKIT_MASTER_DIR"/.test(l) && !ml.slice(Math.max(0, i - 12), i).some((x) => x.includes("cfg(debug_assertions)"))) leak++; });
leak ? no("Master test hooks not guarded by cfg(debug_assertions)") : ok("Master test hooks (TRACKIT_E2E_*, TRACKIT_MASTER_DIR) compiled out of release builds");
// 6. Client never ships the Master key store / no Client build kind mixup
/UNLICENSED-TEST/.test(read("master-app/src-tauri/tauri.conf.json")) ? no("Master config mentions UNLICENSED-TEST") : ok("Master config is independent of Client build kinds");
console.log(bad ? `\nseparation: ${bad} violation(s)` : "\nseparation: OK"); process.exit(bad ? 1 : 0);
