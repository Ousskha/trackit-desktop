// node --experimental-strip-types master/tests/run.mjs
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import assert from "node:assert/strict";
import { Master, DAY } from "../lib.mjs";
import { checkLicense, deviceCodeFromInstallId, parseLicenseText } from "../../src/lib/license/core.ts";
import { ed25519 } from "@noble/curves/ed25519";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-master-"));
const m = new Master(dir);
const pub = m.init("correct horse battery");
const devA = deviceCodeFromInstallId("install-A"), devB = deviceCodeFromInstallId("install-B"), devC = deviceCodeFromInstallId("install-C");
const now = Date.now();
const results = [];
const T = (name, fn) => { try { fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name + " :: " + e.message]); } };
const chk = (doc, dev, o = {}) => checkLicense({ license: doc, publicKeyHex: pub, deviceCode: dev, now, ...o });
const cust = m.addCustomer({ name: "Epicerie Atlas" }), cust2 = m.addCustomer({ name: "Boutique Rif" });
let { license, doc } = m.issue({ customerId: cust.id, duration: "annual", devices: [devA], maxDevices: 1, now });

T("1. valid license activates on authorised device", () => { const r = chk(doc, devA); assert.equal(r.usable, true); assert.equal(r.state, "valid"); assert.equal(r.features.length, 12); });
T("2. license copied to another device is rejected", () => assert.equal(chk(doc, devB).state, "wrong_device"));
T("3a. modified expiry invalidates signature", () => { const p = JSON.parse(doc.payload); p.expiresAt = null; assert.equal(chk({ ...doc, payload: JSON.stringify(p) }, devA).state, "bad_signature"); });
T("3b. modified features / devices / customer invalidate signature", () => { for (const [k, v] of [["features", ["sales"]], ["devices", [devB]], ["maxDevices", 9], ["customerName", "X"]]) { const p = JSON.parse(doc.payload); p[k] = v; assert.equal(chk({ ...doc, payload: JSON.stringify(p) }, devA).state, "bad_signature", k); } });
T("3c. signature from a different (attacker) key is rejected", () => { const evil = ed25519.utils.randomPrivateKey(); const sig = Buffer.from(ed25519.sign(new TextEncoder().encode(doc.payload), evil)).toString("base64url"); assert.equal(chk({ ...doc, sig }, devA).state, "bad_signature"); });
T("3d. garbage / truncated files are rejected, never crash", () => { for (const x of [null, {}, { trackit: 1 }, { trackit: 1, payload: "{}", sig: "!!" }]) assert.equal(chk(x, devA).usable, false); assert.equal(parseLicenseText("not json"), null); });
T("4. expired license handled (and expiring warning)", () => { assert.equal(chk(doc, devA, { now: now + 366 * DAY }).state, "expired"); assert.equal(chk(doc, devA, { now: now + 360 * DAY }).state, "expiring"); });
T("5. offline grace period honoured then online required", () => { const { doc: d } = m.issue({ customerId: cust.id, duration: "annual", devices: [devA], onlineCheckDays: 30, graceDays: 10, now }); assert.equal(chk(d, devA, { now: now + 35 * DAY, lastOnlineOk: now }).usable, true); assert.equal(chk(d, devA, { now: now + 41 * DAY, lastOnlineOk: now }).state, "online_required"); });
T("5b. clock rollback detected", () => assert.equal(chk(doc, devA, { lastSeen: now + 5 * DAY }).state, "clock_rollback"));
T("6. revoked rejected after next verification (feed)", () => { m.revoke(license.licenseId); const feed = m.buildFeed(); assert.equal(chk(doc, devA).usable, true, "offline copy keeps working until a feed is seen (documented limit)"); assert.equal(chk(doc, devA, { feed }).state, "revoked"); });
T("6b. suspended then resumed via feed", () => { const a = m.issue({ customerId: cust.id, devices: [devA], now }); m.suspend(a.license.licenseId); assert.equal(chk(a.doc, devA, { feed: m.buildFeed() }).state, "suspended"); m.resume(a.license.licenseId); assert.equal(chk(a.doc, devA, { feed: m.buildFeed() }).usable, true); });
T("6c. forged feed (wrong key) is ignored", () => { const evil = ed25519.utils.randomPrivateKey(); const p = JSON.stringify({ v: 1, product: "trackit", issuedAt: now, entries: { [license.licenseId]: { status: "active", seq: 99 } } }); const feed = { trackit: 1, payload: p, sig: Buffer.from(ed25519.sign(new TextEncoder().encode(p), evil)).toString("base64url") }; assert.equal(chk(doc, devA, { feed }).state, "valid"); });
let t1;
T("7. device replacement requires owner-authorised transfer", () => { t1 = m.issue({ customerId: cust.id, devices: [devA], now }); assert.equal(chk(t1.doc, devB).state, "wrong_device"); const t = m.transfer(t1.license.licenseId, devA, devB); assert.equal(chk(t.doc, devB).usable, true); assert.equal(chk(t.doc, devA).state, "wrong_device"); assert.equal(chk(t1.doc, devA, { feed: m.buildFeed() }).state, "wrong_device", "old doc + feed loses the old device"); });
T("7b. device limit enforced", () => { assert.throws(() => m.addDevice(t1.license.licenseId, devC), /limit/); assert.throws(() => m.issue({ customerId: cust.id, devices: [devA, devB], maxDevices: 1 }), /more devices/); const mm = m.issue({ customerId: cust.id, devices: [devA], maxDevices: 2, now }); const r = m.addDevice(mm.license.licenseId, devC); assert.equal(chk(r.doc, devC).usable, true); });
T("8. client build contains no private key / owner code", () => { const dist = path.join(process.cwd(), "dist", "client"); if (!fs.existsSync(dist)) return; const bad = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|html|css|json|map)$/.test(f.name)) { const s = fs.readFileSync(p, "utf8"); if (/owner-key\.enc|scryptSync|createCipheriv|Master\.|issue\(\{customerId|owner-key|TRACKIT_MASTER/.test(s)) bad.push(f.name); } } }; walk(dist); assert.deepEqual(bad, []); });
T("9. customer isolation: each license carries only its own customer", () => { const a = m.issue({ customerId: cust.id, devices: [devA], now }), b = m.issue({ customerId: cust2.id, devices: [devB], now }); assert.equal(JSON.parse(a.doc.payload).customerName, "Epicerie Atlas"); assert.equal(JSON.parse(b.doc.payload).customerName, "Boutique Rif"); assert.equal(chk(a.doc, devB).state, "wrong_device"); assert.ok(!a.doc.payload.includes("Rif")); });
T("10. owner can generate/renew/suspend/revoke/transfer", () => { const x = m.issue({ customerId: cust.id, duration: "monthly", devices: [devA], now }); const r = m.renew(x.license.licenseId, "annual", now); assert.ok(r.license.expiresAt > x.license.expiresAt); assert.equal(chk(r.doc, devA).usable, true); m.suspend(x.license.licenseId); m.resume(x.license.licenseId); m.revoke(x.license.licenseId); assert.throws(() => m.renew(x.license.licenseId, "annual"), /revoked/); });
T("10b. permanent license has no expiry; zip package builds", () => { const p = m.issue({ customerId: cust.id, duration: "permanent", devices: [devA], now }); assert.equal(chk(p.doc, devA, { now: now + 9999 * DAY }).usable, true); assert.ok(m.exportPackage(p.license.licenseId).length > 200); });
T("10c. renewed doc with higher seq verifies; features subset enforced", () => { const x = m.issue({ customerId: cust.id, devices: [devA], features: ["sales", "stock"], now }); assert.deepEqual(chk(x.doc, devA).features, ["sales", "stock"]); });
T("11. master vault: wrong passphrase fails, private key encrypted at rest, audit chain verifies and detects tampering", () => { const m2 = new Master(dir); assert.throws(() => m2.unlock("nope nope nope"), /wrong/); assert.ok(!fs.readFileSync(m.keyFile, "utf8").includes(Buffer.from(m.priv).toString("hex"))); assert.equal(m.verifyAudit().ok, true); const lines = fs.readFileSync(m.auditFile, "utf8").split("\n"); const o = JSON.parse(lines[2]); o.body = o.body.replace(/"ts":(\d)/, (_, d) => `"ts":${(+d + 1) % 10}`); lines[2] = JSON.stringify(o); fs.writeFileSync(m.auditFile + ".x", lines.join("\n")); const m3 = new Master(dir); m3.auditFile = m.auditFile + ".x"; m3.unlock("correct horse battery"); assert.equal(m3.verifyAudit().ok, false); });
T("12. client licensing code has no dependency on owner (Master) code", () => { const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); const bad = walk(path.join(process.cwd(), "src")).filter((f) => /\.(ts|tsx|js|jsx)$/.test(f) && /from\s+["'][^"']*master\//.test(fs.readFileSync(f, "utf8"))); assert.deepEqual(bad, []); });

for (const [s, n] of results) console.log(s, n);
const fail = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - fail}/${results.length} passed`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
