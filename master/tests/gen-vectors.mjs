// Generates signed cross-implementation test vectors (TypeScript core <-> Rust core).
//   node --experimental-strip-types master/tests/gen-vectors.mjs
// The key used here is a throw-away test key created in a temp dir; vectors only contain the PUBLIC key.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { Master, DAY } from "../lib.mjs";
import { deviceCodeFromInstallId } from "../../src/lib/license/core.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-vec-"));
const m = new Master(dir);
const pub = m.init("vector generation passphrase");
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const A = deviceCodeFromInstallId("vec-A"), B = deviceCodeFromInstallId("vec-B"), C = deviceCodeFromInstallId("vec-C");
const cust = m.addCustomer({ name: "Vector Shop" });
const parts = (xs) => xs.map((x) => (x ? x.padEnd(16, "0") : ""));
const hwA = parts(["aa", "bb", "cc", "dd", "ee"]);
const cases = [];
const add = (name, doc, o, expect) => cases.push({ name, license: doc, device_code: o.device ?? A, device_parts: o.parts ?? [], now: o.now ?? NOW, feed: o.feed ?? null, last_seen: o.last_seen ?? 0, last_online_ok: o.last_online_ok ?? null, expect_state: expect, expect_usable: ["valid", "expiring"].includes(expect) });
const issue = (extra = {}) => m.issue({ customerId: cust.id, devices: [A], now: NOW, ...extra });

const v1 = issue();
add("v1 valid", v1.doc, {}, "valid");
add("v1 other device", v1.doc, { device: B }, "wrong_device");
add("v1 expired", v1.doc, { now: NOW + 366 * DAY }, "expired");
add("v1 expiring", v1.doc, { now: NOW + 360 * DAY }, "expiring");
add("v1 clock rollback", v1.doc, { last_seen: NOW + 5 * DAY }, "clock_rollback");
const tamp = JSON.parse(v1.doc.payload); tamp.expiresAt = null;
add("tampered expiry", { ...v1.doc, payload: JSON.stringify(tamp) }, {}, "bad_signature");
add("garbage sig", { ...v1.doc, sig: "AAAA" }, {}, "bad_signature");
add("no license", null, {}, "not_activated");
const perm = issue({ duration: "permanent" });
add("permanent far future", perm.doc, { now: NOW + 9000 * DAY }, "valid");
const online = issue({ onlineCheckDays: 30, graceDays: 10 });
add("online ok in grace", online.doc, { now: NOW + 35 * DAY, last_online_ok: NOW }, "valid");
add("online required", online.doc, { now: NOW + 41 * DAY, last_online_ok: NOW }, "online_required");
const f = issue();
m.revoke(f.license.licenseId); add("revoked by feed", f.doc, { feed: m.buildFeed(NOW) }, "revoked");
const g = issue(); m.suspend(g.license.licenseId); add("suspended by feed", g.doc, { feed: m.buildFeed(NOW) }, "suspended");
m.resume(g.license.licenseId); add("resumed by feed", g.doc, { feed: m.buildFeed(NOW) }, "valid");
const t = issue(); const t2 = m.transfer(t.license.licenseId, A, B);
add("transfer: new doc on new device", t2.doc, { device: B }, "valid");
add("transfer: old doc + feed, old device", t.doc, { feed: m.buildFeed(NOW) }, "wrong_device");
const r = issue({ duration: "monthly" }); m.renew(r.license.licenseId, "annual", NOW);
add("renew via feed extends expiry", r.doc, { now: NOW + 60 * DAY, feed: m.buildFeed(NOW) }, "valid");
// v2 tolerant hardware matching (3 of 5)
const h = issue({ hw: { [A]: hwA } });
add("v2 exact code", h.doc, { parts: hwA }, "valid");
add("v2 other code, 4/5 parts", h.doc, { device: C, parts: parts(["aa", "bb", "cc", "dd", "zz"]) }, "valid");
add("v2 other code, 3/5 parts", h.doc, { device: C, parts: parts(["aa", "xx", "cc", "dd", "zz"]) }, "valid");
add("v2 other code, 2/5 parts", h.doc, { device: C, parts: parts(["aa", "xx", "cc", "yy", "zz"]) }, "wrong_device");
add("v2 OS-image clone: guid+cpu+disk match but no hardware anchor", h.doc, { device: C, parts: parts(["aa", "xx", "yy", "dd", "ee"]) }, "wrong_device");
add("v2 board swapped, uuid kept: still valid", h.doc, { device: C, parts: parts(["aa", "bb", "yy", "dd", "ee"]) }, "valid");
add("v2 disk+os reinstall (guid,disk new): uuid+board+cpu keep it valid", h.doc, { device: C, parts: parts(["nn", "bb", "cc", "dd", "mm"]) }, "valid");
const hNoAnchor = issue({ hw: { [A]: parts(["aa", "", "", "dd", "ee"]) } });
add("v2 license without recorded anchors: 3 plain matches suffice", hNoAnchor.doc, { device: C, parts: parts(["aa", "", "", "dd", "ee"]) }, "valid");
add("v2 empty parts never match", h.doc, { device: C, parts: ["", "", "", "", ""] }, "wrong_device");
add("v2 missing slots not counted", h.doc, { device: C, parts: parts(["aa", "bb", "", "", ""]) }, "wrong_device");

const sp = issue({ duration: "monthly" }); const spNew = m.renew(sp.license.licenseId, "annual", NOW);
const extra = { seq_pair: { device_code: A, now: NOW, old: sp.doc, new: spNew.doc }, feed_revoke: { license: f.doc, feed: m.buildFeed(NOW), device_code: A, now: NOW }, feed_stale: { license: g.doc, device_code: A, now: NOW } };
// an older feed (issued before the revocation feed) to prove stale feeds are refused
extra.feed_older = m.buildFeed(NOW - 10 * DAY);

const out = path.resolve("crates/trackit-license/tests/vectors.json");
fs.writeFileSync(out, JSON.stringify({ public_key: pub, cases, extra }, null, 1));
console.log("wrote", cases.length, "vectors ->", out);
fs.rmSync(dir, { recursive: true, force: true });
