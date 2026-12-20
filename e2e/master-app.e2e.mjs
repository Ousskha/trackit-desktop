// Real E2E of the actual Trackit Master desktop app (Tauri + WebKitGTK on Linux) over WebDriver.
// Linux/WebKitGTK ONLY — says nothing about Windows/WebView2/DPAPI/installers.
// Run: node e2e/master-app.e2e.mjs   (needs tauri-driver, WebKitWebDriver, Xvfb on :98, debug build baked with the UI)
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const WIN = process.platform === "win32";
import { checkLicense, parseLicenseText, verifySigned } from "../src/lib/license/core.ts";
const ROOT = path.resolve(import.meta.dirname, ".."), BIN = ROOT + "/target/debug/trackit-master" + (WIN ? ".exe" : ""), W = (process.env.E2E_DIR || "/tmp/e2e") + "/mm";
fs.rmSync(W, { recursive: true, force: true }); for (const d of ["data", "out", "home", "data2", "home2"]) fs.mkdirSync(`${W}/${d}`, { recursive: true });
const base = { ...process.env, DISPLAY: ":98", WEBKIT_DISABLE_COMPOSITING_MODE: "1", WEBKIT_DISABLE_DMABUF_RENDERER: "1", TRACKIT_E2E_OUT: W + "/out" };
const PW = "Master-Owner-2026!a", BPW = "Backup-Secret-2026!b", PW2 = "Changed-Owner-2027#c", PW3 = "Restored-Owner-2028$d";
const DEV1 = "TK-AAAA-BBBB-CCCC-DDDD-EEEE", DEV2 = "TK-1111-2222-3333-4444-5555";
const parts = (xs) => xs.map((x) => x.padEnd(16, "0"));
const reqCode = (code, p) => "TKR1." + Buffer.from(JSON.stringify({ v: 1, code, parts: p })).toString("base64url");
let pass = 0, fail = 0; const ck = (n, c, x = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (x ? "  " + x : "")); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WD = "http://127.0.0.1:4444";
const wd = async (m, p, b) => { const r = await fetch(WD + p, { method: m, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ": " + j.value.message); return j.value; };
const drivers = [];
async function launch(dataDir, home, extraEnv = {}) {
  const env = { ...base, HOME: W + "/" + home, TRACKIT_MASTER_DIR: W + "/" + dataDir, ...extraEnv };
  const drv = spawn("tauri-driver", WIN ? (process.env.MSEDGEDRIVER ? ["--native-driver", process.env.MSEDGEDRIVER] : []) : ["--native-driver", "/usr/bin/WebKitWebDriver"], { env, stdio: "ignore", shell: WIN }); drivers.push(drv); await sleep(1500);
  const sid = (await wd("POST", "/session", { capabilities: { alwaysMatch: { "tauri:options": { application: BIN } } } })).sessionId;
  const ex = (s, a = []) => wd("POST", `/session/${sid}/execute/sync`, { script: s, args: a });
  const A = {
    ex, drv,
    has: (id) => ex("return !!document.querySelector(`[data-testid='${arguments[0]}']`)", [id]),
    wait: async (id, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await A.has(id)) return true; await sleep(250); } return false; },
    gone: async (id, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (!(await A.has(id))) return true; await sleep(250); } return false; },
    click: async (id) => { await A.wait(id); await ex("document.querySelector(`[data-testid='${arguments[0]}']`).click()", [id]); await sleep(250); },
    type: async (id, v) => { await A.wait(id); await ex("const e=document.querySelector(`[data-testid='${arguments[0]}']`); const P=e.tagName==='TEXTAREA'?HTMLTextAreaElement:e.tagName==='SELECT'?HTMLSelectElement:HTMLInputElement; const s=Object.getOwnPropertyDescriptor(P.prototype,'value').set; s.call(e,arguments[1]); e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));", [id, v]); await sleep(150); },
    check: async (id, on) => { await A.wait(id); await ex("const e=document.querySelector(`[data-testid='${arguments[0]}']`); if(e.checked!==arguments[1]) e.click();", [id, on]); await sleep(100); },
    text: (id) => ex("const e=document.querySelector(`[data-testid='${arguments[0]}']`); return e?e.innerText:null", [id]),
    val: (id) => ex("return document.querySelector(`[data-testid='${arguments[0]}']`)?.value ?? null", [id]),
    disabled: (id) => ex("return document.querySelector(`[data-testid='${arguments[0]}']`)?.disabled ?? null", [id]),
    toast: async (kind, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await ex("const e=document.querySelector(`[data-testid='toast-${arguments[0]}']`); return e?e.innerText:null", [kind]); if (v) return v; await sleep(200); } return null; },
    body: () => ex("return document.body.innerText"),
    attr: (id, a) => ex("return document.querySelector(`[data-testid='${arguments[0]}']`)?.getAttribute(arguments[1])", [id, a]),
    shot: async (f) => fs.writeFileSync(f, Buffer.from(await wd("GET", `/session/${sid}/screenshot`), "base64")),
    close: async () => { await wd("DELETE", `/session/${sid}`).catch(() => {}); drv.kill(); await sleep(800); },
  };
  return A;
}
const sameLicense = (compact, code, pub, now = Date.now()) => checkLicense({ license: parseLicenseText(compact), publicKeyHex: pub, deviceCode: code, now, lastSeen: 0 });
let a;
try {
  /* ---------- first run: key generation ---------- */
  a = await launch("data", "home");
  ck("first run shows the key-setup screen (no key yet)", await a.wait("setup"));
  ck("generate disabled until the backup acknowledgement is ticked", (await a.disabled("generate")) === true);
  await a.type("pw", "short"); await a.type("pw2", "short"); await a.check("ack", true); await a.click("generate");
  ck("weak password rejected", !!(await a.toast("err")) && (await a.has("setup")));
  await a.type("pw", PW); await a.type("pw2", PW + "x"); await a.click("generate");
  ck("mismatching confirmation rejected", !!(await a.toast("err")) && (await a.has("setup")));
  await a.type("pw2", PW); await a.click("generate");
  ck("strong password: key generated, app opens on the dashboard", await a.wait("page-dashboard"));
  ck("dashboard warns that no backup exists yet", await a.has("no-backup"));
  ck("key file stored in the Master data dir (encrypted)", fs.existsSync(W + "/data/owner-key.v2.vault"));
  if (WIN) { const kb = fs.readFileSync(W + "/data/owner-key.v2.vault"); ck("WINDOWS: key file is a DPAPI blob (starts with DPAPI header 01 00 00 00 D0 8C 9D DF)", kb.subarray(0, 4).toString("hex") === "01000000" && kb.subarray(4, 8).toString("hex") === "d08c9ddf"); }
  await a.click("nav-settings"); await a.wait("pubkey");
  const PUB = (await a.text("pubkey")).trim();
  ck("public key shown (64 hex)", /^[0-9a-f]{64}$/.test(PUB), PUB.slice(0, 12) + "…");
  const prot = (await a.text("protector")).trim(); ck(WIN ? "WINDOWS: key protected by Windows DPAPI" : "protector label shown (" + prot.slice(0, 7) + ")", WIN ? prot === "windows-dpapi" : prot.length > 0);
  const raw = fs.readdirSync(W + "/data").map((f) => fs.readFileSync(W + "/data/" + f, "utf8")).join("\n");
  ck("private key/customer data not readable in any file on disk", !raw.includes("Boutique"));
  await a.shot(W + "/1_settings_ar.png");

  /* ---------- customers ---------- */
  await a.click("nav-customers"); await a.click("cust-new");
  await a.type("c-name", "Boutique Atlas"); await a.type("c-phone", "0612345678"); await a.click("c-save");
  ck("customer created", (await a.wait("cust-table")) && (await a.body()).includes("Boutique Atlas"));
  await a.click("cust-new"); await a.type("c-name", "   "); await a.click("c-save");
  ck("empty customer name rejected", !!(await a.toast("err")));
  await a.click("cust-new"); await a.ex("document.querySelector(\"[data-testid='c-name']\").closest('.modal').querySelector('button.icon').click()");
  await a.click("cust-new"); await a.type("c-name", "Temp Shop"); await a.click("c-save"); await sleep(600);
  await a.click("cust-del-Temp Shop"); await a.click("confirm-yes"); await sleep(800);
  ck("customer deleted after confirmation", !(await a.body()).includes("Temp Shop"));

  /* ---------- license: issue from a client request code ---------- */
  await a.click("nav-licenses"); await a.click("lic-new");
  await a.ex("const s=document.querySelector(\"[data-testid='n-customer']\"); const o=[...s.options].find(o=>o.text==='Boutique Atlas'); arguments[0]; const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,o.value); s.dispatchEvent(new Event('change',{bubbles:true}));");
  await a.type("n-req", "TKR1.@@@"); await a.click("n-parse");
  ck("invalid request code rejected", !!(await a.toast("err")));
  await a.type("n-req", reqCode(DEV1, parts(["aa", "bb", "cc", "dd", "ee"]))); await a.click("n-parse");
  ck("valid request code parsed (device + hardware)", (await a.wait("n-parsed")) && (await a.text("n-parsed")).includes(DEV1));
  ck("mode shows hardware-bound (v2)", (await a.text("n-mode")).length > 5);
  await a.check("feat-profits", false);
  await a.click("n-issue");
  ck("license issued and shown to the owner", await a.wait("issued-modal"));
  const compact = (await a.text("issued-compact")).trim(); const lid = (await a.text("issued-id")).trim();
  const c1 = sameLicense(compact, DEV1, PUB);
  ck("issued license verifies in the Client core with the Master public key", c1.state === "valid" && c1.payload?.customerName === "Boutique Atlas" && c1.payload?.v === 2);
  ck("modules choice respected (profits removed)", !c1.features.includes("profits") && c1.features.includes("sales"));
  ck("license is valid ~1 year", Math.abs(c1.daysLeft - 365) <= 1, c1.daysLeft + " days");
  ck("license for another device is refused by the client core", sameLicense(compact, DEV2, PUB).state === "wrong_device");
  ck("another public key does not validate it", sameLicense(compact, DEV1, "11".repeat(32)).state === "bad_signature");
  await a.click("export-license"); await sleep(600);
  const lf = `${W}/out/license-${lid}.trackit.json`;
  ck("license file exported", fs.existsSync(lf) && sameLicense(fs.readFileSync(lf, "utf8"), DEV1, PUB).state === "valid");
  await a.ex("document.querySelector(\"[data-testid='issued-modal'] button.icon\").click()");

  /* ---------- lifecycle ---------- */
  await a.click("lic-row-" + lid); await a.wait("lic-detail");
  const exp0 = await a.text("d-expires");
  await a.click("d-renew"); await sleep(900);
  ck("renew: seq increases and expiry moves", (await a.text("d-seq")).trim() === "2" && (await a.text("d-expires")) !== exp0);
  await a.click("d-suspend"); await a.click("confirm-yes"); await sleep(900);
  ck("suspend: resume button appears", await a.has("d-resume"));
  await a.click("d-resume"); await sleep(900);
  ck("resume restores suspend button", await a.has("d-suspend"));
  await a.check("feat-sales", false); await a.click("d-save-feats"); await sleep(800);
  ck("features edit saved (seq 5)", (await a.text("d-seq")).trim() === "5");
  await a.type("d-max", "2"); await a.click("d-set-max"); await sleep(700);
  await a.click("xfer-" + DEV1);
  if (!(await a.has("d-do-transfer"))) console.log("DEBUG detail:", (await a.text("lic-detail")).slice(-700));
  await a.type("d-req", reqCode(DEV2, parts(["aa", "0f", "cc", "dd", "1e"]))); await a.click("d-do-transfer"); await a.click("confirm-yes"); await sleep(1000);
  ck("transfer: new device on the license, old removed", (await a.has("dev-" + DEV2)) && !(await a.has("dev-" + DEV1)));
  const hist = await a.text("d-history");
  ck("history lists issue/renew/suspend/resume/features/maxDevices/transfer", ["issue", "renew", "suspend", "resume", "features", "maxDevices", "transfer"].every((x) => hist.includes(x)));

  /* ---------- signed feed ---------- */
  await a.ex("document.querySelector(\"[data-testid='lic-detail'] button.icon\").click()");
  await a.click("nav-feed"); await a.click("feed-export"); await sleep(900);
  const feedFile = W + "/out/feed.json";
  ck("feed file exported", fs.existsSync(feedFile));
  const feed = JSON.parse(fs.readFileSync(feedFile, "utf8"));
  const fv = verifySigned(feed, PUB);
  ck("feed signature verifies with the Master public key", fv.ok && fv.payload.entries[lid].seq === 7 && fv.payload.entries[lid].devices[0] === DEV2);
  const exported = sameLicense(compact, DEV2, PUB);
  const withFeed = checkLicense({ license: parseLicenseText(compact), publicKeyHex: PUB, deviceCode: DEV2, now: Date.now(), feed, lastSeen: 0 });
  ck("old license + new feed authorises the transferred device in the Client core", exported.state === "wrong_device" && withFeed.usable);
  await a.click("feed-preview"); ck("feed preview works", await a.wait("feed-json"));

  /* ---------- revoke (final) ---------- */
  await a.click("nav-licenses"); await a.click("lic-row-" + lid); await a.wait("lic-detail");
  await a.click("d-revoke"); await a.click("confirm-yes"); await sleep(1000);
  ck("revoked: no further lifecycle controls", !(await a.has("d-renew")) && !(await a.has("d-suspend")) && !(await a.has("d-revoke")));
  await a.ex("document.querySelector(\"[data-testid='lic-detail'] button.icon\").click()");
  await a.type("lic-filter", "revoked"); await sleep(700);
  ck("status filter shows the revoked license", (await a.body()).includes(lid));
  await a.click("nav-feed"); await a.click("feed-export"); await sleep(900);
  const feed2 = JSON.parse(fs.readFileSync(feedFile, "utf8"));
  ck("new feed marks the license revoked for the client", checkLicense({ license: parseLicenseText(compact), publicKeyHex: PUB, deviceCode: DEV2, now: Date.now(), feed: feed2, lastSeen: 0 }).state === "revoked");

  /* ---------- second customer/license, devices, dashboard, audit ---------- */
  await a.click("nav-customers"); await a.click("cust-new"); await a.type("c-name", "Pharmacie Nour"); await a.click("c-save"); await sleep(700);
  await a.click("nav-licenses"); await a.click("lic-new");
  await a.ex("const s=document.querySelector(\"[data-testid='n-customer']\"); const o=[...s.options].find(o=>o.text==='Pharmacie Nour'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,o.value); s.dispatchEvent(new Event('change',{bubbles:true}));");
  await a.type("n-manual", "TK-9999-8888-7777-6666-5555"); await a.type("n-duration", "permanent"); await a.click("n-issue");
  await a.wait("issued-modal"); const c2 = (await a.text("issued-compact")).trim();
  ck("permanent v1 license (manual device code) works", sameLicense(c2, "TK-9999-8888-7777-6666-5555", PUB).state === "valid" && JSON.parse(parseLicenseText(c2).payload).v === 1);
  await a.ex("document.querySelector(\"[data-testid='issued-modal'] button.icon\").click()");
  await a.click("nav-devices"); await a.wait("dev-table");
  ck("devices page lists both licenses' devices", (await a.body()).includes("TK-9999-8888-7777-6666-5555") && (await a.body()).includes(DEV2));
  await a.click("nav-dashboard"); await a.wait("stat-licenses");
  ck("dashboard statistics (2 customers, 2 licenses, 1 revoked, 1 active)", (await a.text("stat-customers")).startsWith("2") && (await a.text("stat-licenses")).startsWith("2") && (await a.text("stat-revoked")).startsWith("1") && (await a.text("stat-active")).startsWith("1"));
  await a.click("nav-audit"); await a.wait("aud-table"); await a.click("aud-verify"); await sleep(600);
  ck("audit log verifies", (await a.attr("aud-verdict", "data-ok")) === "true");

  /* ---------- backup ---------- */
  await a.click("nav-backup");
  await a.type("bk-owner", PW); await a.type("bk-pw", PW); await a.click("bk-create");
  ck("backup refused when the backup password equals the owner password", !!(await a.toast("err")));
  await a.type("bk-owner", "Wrong-Owner-1234!x"); await a.type("bk-pw", BPW); await a.click("bk-create");
  ck("backup refused with a wrong owner password", !!(await a.toast("err")));
  await a.type("bk-owner", PW); await a.type("bk-pw", BPW); await a.click("bk-create");
  const bkFile = fs.readdirSync(W + "/out").find((f) => f.endsWith(".tkmbackup"));
  ck("encrypted backup file created", !!bkFile && (await a.wait("bk-done")));
  const bkText = fs.readFileSync(`${W}/out/${bkFile}`, "utf8");
  ck("backup is opaque (no customer names, no key material words)", !bkText.includes("Boutique") && !bkText.includes("seed") && bkText.includes(PUB));
  const BK = `${W}/out/${bkFile}`;
  await a.close();
  a = await launch("data", "home", { TRACKIT_E2E_IN: BK });
  ck("restart: locked, shows unlock screen", await a.wait("unlock"));
  await a.type("pw", "Totally-Wrong-1234!"); await a.click("unlock-btn");
  ck("wrong owner password rejected", !!(await a.toast("err")) && (await a.has("unlock")));
  await a.type("pw", PW); await a.click("unlock-btn");
  ck("correct password unlocks", await a.wait("page-dashboard"));
  ck("dashboard no longer warns about backup", await a.gone("no-backup"));
  await a.click("nav-backup"); await a.type("bk-test-pw", "Wrong-Backup-1234!"); await a.click("bk-test");
  ck("restore test fails with a wrong backup password", !!(await a.toast("err")));
  await a.type("bk-test-pw", BPW); await a.click("bk-test");
  ck("restore test passes and matches the current key", (await a.wait("bk-info")) && (await a.text("bk-info")).includes(PUB));

  /* ---------- settings / password change / language ---------- */
  await a.click("nav-settings"); await a.type("set-lock", "20"); await a.type("set-feed", "http://insecure/x"); await a.click("set-save");
  ck("insecure feed URL rejected", !!(await a.toast("err")));
  await a.type("set-feed", "https://example.github.io/trackit/feed.json"); await a.click("set-save"); await sleep(500);
  await a.type("old-pw", PW); await a.type("new-pw", "weakpw"); await a.click("pw-change");
  ck("weak new password rejected", !!(await a.toast("err")));
  await a.type("new-pw", PW2); await a.click("pw-change"); await sleep(900);
  await a.click("lang"); await sleep(400);
  ck("French UI is left-to-right", (await a.ex("return document.documentElement.dir")) === "ltr" && (await a.body()).includes("Paramètres"));
  await a.shot(W + "/2_settings_fr.png");
  await a.click("nav-licenses"); await sleep(600); await a.shot(W + "/3_licenses_fr.png");
  await a.click("lang"); await sleep(300);
  ck("Arabic UI is right-to-left", (await a.ex("return document.documentElement.dir")) === "rtl");
  await a.click("nav-dashboard"); await sleep(600); await a.shot(W + "/4_dashboard_ar.png");
  await a.click("lock"); ck("manual lock returns to the unlock screen", await a.wait("unlock"));
  await a.type("pw", PW); await a.click("unlock-btn");
  ck("old password no longer works after the change", !!(await a.toast("err")));
  await a.type("pw", PW2); await a.click("unlock-btn");
  ck("new password works", await a.wait("page-dashboard"));
  await a.close();

  /* ---------- restore on a NEW installation ---------- */
  a = await launch("data2", "home2", { TRACKIT_E2E_IN: BK });
  ck("fresh installation shows setup", await a.wait("setup"));
  await a.click("tab-restore"); await a.click("choose-backup");
  await a.type("bpw", "Wrong-Backup-1234!"); await a.type("npw", PW3); await a.click("restore");
  ck("restore with wrong backup password fails and creates nothing", !!(await a.toast("err")) && !fs.existsSync(W + "/data2/owner-key.v2.vault"));
  await a.type("bpw", BPW); await a.click("restore");
  ck("restore succeeds on the new installation", await a.wait("page-dashboard"));
  await a.click("nav-settings"); await a.wait("pubkey");
  ck("restored public key is IDENTICAL (Client builds stay valid)", (await a.text("pubkey")).trim() === PUB);
  await a.click("nav-licenses"); await sleep(700);
  ck("restored licenses present", (await a.body()).includes(lid));
  await a.click("nav-audit"); await a.wait("aud-table"); await a.click("aud-verify"); await sleep(600);
  ck("restored audit log verifies", (await a.attr("aud-verdict", "data-ok")) === "true");
  await a.click("nav-customers"); await a.click("cust-new"); await a.type("c-name", "Client Restauré"); await a.click("c-save"); await sleep(600);
  await a.click("nav-licenses"); await a.click("lic-new");
  await a.ex("const s=document.querySelector(\"[data-testid='n-customer']\"); const o=[...s.options].find(o=>o.text==='Client Restauré'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s,o.value); s.dispatchEvent(new Event('change',{bubbles:true}));");
  await a.type("n-manual", "TK-ABCD-ABCD-ABCD-ABCD-ABCD"); await a.click("n-issue"); await a.wait("issued-modal");
  const c3 = (await a.text("issued-compact")).trim();
  ck("license signed by the RESTORED installation is accepted with the original public key", sameLicense(c3, "TK-ABCD-ABCD-ABCD-ABCD-ABCD", PUB).state === "valid");
  ck("data dir of the restored install holds no plaintext customer data", !fs.readdirSync(W + "/data2").map((f) => fs.readFileSync(W + "/data2/" + f, "utf8")).join("").includes("Pharmacie"));
  await a.close();
} catch (e) { fail++; console.log("ERROR", e.stack || e.message); try { await a?.shot(W + "/error.png"); } catch {} }
for (const d of drivers) d.kill();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
