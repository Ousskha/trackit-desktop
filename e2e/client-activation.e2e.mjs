// Usage (Linux dev box): see docs/WINDOWS_VALIDATION.md. Needs tauri-driver + WebKitWebDriver, a debug build baked with the Master test key.
// Real E2E: actual Trackit Client (Tauri/WebKitGTK) driven over WebDriver; licenses issued by the real Master engine.
import { Master } from "/home/claude/new/VENDOFLOW-NEXT-main/master/lib.mjs";
import { spawn } from "node:child_process"; import fs from "node:fs";
const BIN = "/home/claude/new/VENDOFLOW-NEXT-main/target/debug/trackit", HOME = "/tmp/e2e/home";
fs.rmSync(HOME, { recursive: true, force: true }); fs.mkdirSync(HOME, { recursive: true });
const env = { ...process.env, HOME, XDG_DATA_HOME: HOME + "/.local/share", DISPLAY: ":98", WEBKIT_DISABLE_COMPOSITING_MODE: "1", WEBKIT_DISABLE_DMABUF_RENDERER: "1" };
const m = new Master("/tmp/e2e/m"); m.unlock("e2e passphrase 123");
let pass = 0, fail = 0; const ck = (n, c, x = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (x ? "  " + x : "")); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = "http://127.0.0.1:4444";
const wd = async (method, path, body) => { const r = await fetch(W + path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ": " + j.value.message); return j.value; };
const drv = spawn("tauri-driver", ["--native-driver", "/usr/bin/WebKitWebDriver"], { env, stdio: "ignore" });
await sleep(1500);
async function open() {
  const s = await wd("POST", "/session", { capabilities: { alwaysMatch: { "tauri:options": { application: BIN } } } });
  const sid = s.sessionId; const ex = (script, args = []) => wd("POST", `/session/${sid}/execute/sync`, { script, args });
  const exa = (script, args = []) => wd("POST", `/session/${sid}/execute/async`, { script, args });
  return { sid, ex, exa, close: () => wd("DELETE", `/session/${sid}`).catch(() => {}), shot: async (f) => fs.writeFileSync(f, Buffer.from(await wd("GET", `/session/${sid}/screenshot`), "base64")) };
}
async function waitFor(a, js, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await a.ex(js); if (v) return v; } catch {} await sleep(400); } return null; }
const status = (a) => a.exa("const d=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke('license_status').then(d)");
async function typeLicense(a, text) {
  await a.ex("const t=document.querySelector('textarea'); t.focus(); const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; set.call(t, arguments[0]); t.dispatchEvent(new Event('input',{bubbles:true}));", [text]);
  await sleep(300);
  await a.ex("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='تفعيل').click()");
  await sleep(1200);
}
let a = await open();
try {
  const onAct = await waitFor(a, "return document.querySelector('code') && /TK-/.test(document.querySelector('code').textContent)");
  ck("fresh install shows the activation screen (app locked)", !!onAct);
  const code = (await a.ex("return document.querySelectorAll('code')[0].textContent")).trim();
  const req = (await a.ex("return document.querySelectorAll('code')[1].textContent")).trim();
  const st0 = await status(a);
  ck("device ID shown == Rust device code, TK-XXXX shape", code === st0.device.code && /^TK(-[0-9A-F]{4}){5}$/.test(code), code);
  const rq = JSON.parse(Buffer.from(req.replace("TKR1.", ""), "base64url").toString());
  ck("request code decodes to same device code + 5 hardware parts", req.startsWith("TKR1.") && rq.code === code && rq.parts.length === 5, `native=${st0.device.native}`);
  ck("status: release build, enforced, not_activated", st0.buildKind === "release" && st0.enforced && st0.check.state === "not_activated");
  await a.shot("/tmp/e2e/1_activation.png");

  const cust = m.addCustomer({ name: "Boutique Atlas E2E" });
  // 1. forged signature
  const good = m.issue({ customerId: cust.id, devices: [code], hw: { [code]: rq.parts } });
  const forged = JSON.parse(JSON.stringify(good.doc)); forged.payload = forged.payload.replace("Boutique Atlas E2E", "Boutique Atlas HACK");
  await typeLicense(a, JSON.stringify(forged));
  let st = await status(a);
  ck("tampered payload (invalid signature) rejected, still locked", !st.check.usable && st.check.state === "not_activated");
  ck("UI still on activation screen after forged license", !!(await a.ex("return !!document.querySelector('textarea')")));
  // 2. other device
  const other = m.issue({ customerId: cust.id, devices: ["TK-AAAA-BBBB-CCCC-DDDD-EEEE"] });
  await typeLicense(a, JSON.stringify(other.doc));
  st = await status(a);
  ck("license bound to another device rejected, still locked", !st.check.usable && st.check.state === "not_activated");
  // 3. other device but with another machine's hardware record (copied file on a different PC)
  const otherPc = m.issue({ customerId: cust.id, devices: ["TK-AAAA-BBBB-CCCC-DDDD-EEEE"], hw: { "TK-AAAA-BBBB-CCCC-DDDD-EEEE": ["x1","x2","x3","x4","x5"].map((x)=>x.padEnd(16,"0")) } });
  await typeLicense(a, JSON.stringify(otherPc.doc));
  st = await status(a);
  ck("v2 license of a different physical PC rejected", !st.check.usable);
  // 4. valid license
  await typeLicense(a, JSON.stringify(good.doc));
  st = await status(a);
  ck("valid license accepted (usable)", st.check.usable && st.check.state === "valid", st.check.state);
  ck("customer name correct", st.check.payload?.customerName === "Boutique Atlas E2E");
  ck("expiry ~1 year (annual)", Math.abs((st.check.effectiveExpiresAt - Date.now()) / 86400000 - 365) < 3, `${st.check.daysLeft} days`);
  const unlocked = await waitFor(a, "return !document.querySelector('textarea') && document.body.innerText.length>20");
  ck("application unlocked (activation screen gone)", !!unlocked);
  await a.shot("/tmp/e2e/2_unlocked.png");
  fs.writeFileSync("/tmp/e2e/vault_files.txt", (fs.readdirSync(HOME, { recursive: true })).join("\n"));
  await a.close(); await sleep(1500);
  // 5. restart
  a = await open();
  await waitFor(a, "return document.body.innerText.length>20");
  st = await status(a);
  ck("after restart: license persisted & still valid", st.check.usable && st.check.payload?.customerName === "Boutique Atlas E2E");
  ck("after restart: no activation screen", !(await a.ex("return !!document.querySelector('textarea')")));
  await a.close(); await sleep(1000);
  // 6. corrupt vault
  const vf = fs.readdirSync(HOME, { recursive: true }).map((f) => HOME + "/" + f).find((f) => f.endsWith("license.vault"));
  ck("vault file exists on disk", !!vf, vf);
  const raw = fs.readFileSync(vf); ck("vault is not plain text (no customer name / signature in file)", !raw.includes("Boutique") && !raw.includes("payload"));
  raw[raw.length - 5] ^= 0xff; fs.writeFileSync(vf, raw);
  a = await open(); await waitFor(a, "return document.body.innerText.length>20");
  st = await status(a);
  ck("corrupted vault → treated as not activated (app locked again)", !st.check.usable && st.check.state === "not_activated");
  await a.shot("/tmp/e2e/3_corrupt_vault.png");
  await a.close();
  // 7. vault deleted -> reactivate works
  fs.rmSync(vf);
  a = await open(); await waitFor(a, "return document.querySelector('textarea')");
  await typeLicense(a, JSON.stringify(good.doc)); st = await status(a);
  ck("re-activation after vault loss works with the same license file", st.check.usable);
  await a.close();
} catch (e) { fail++; console.log("ERROR", e.message); try { await a.close(); } catch {} }
drv.kill(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
