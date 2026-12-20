// Cross-app E2E: the real Trackit Master issues a license that the real Trackit Client activates.
// Phases (run by e2e/run-cross.sh): setup → (build Client with Master's PUBLIC key) → activate. Linux/WebKitGTK only.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const WIN = process.platform === "win32";
const ROOT = path.resolve(import.meta.dirname, ".."), X = (process.env.E2E_DIR || "/tmp/e2e") + "/xm", PHASE = process.argv[2];
const MASTER = ROOT + "/target/debug/trackit-master" + (WIN ? ".exe" : ""), CLIENT = ROOT + "/target/debug/trackit" + (WIN ? ".exe" : "");
const PW = "Cross-Owner-2026!a";
const base = { ...process.env, DISPLAY: ":98", WEBKIT_DISABLE_COMPOSITING_MODE: "1", WEBKIT_DISABLE_DMABUF_RENDERER: "1" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ck = (n, c, x = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (x ? "  " + x : "")); };
const WD = "http://127.0.0.1:4444";
const wd = async (m, p, b) => { const r = await fetch(WD + p, { method: m, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ": " + j.value.message); return j.value; };
async function app(bin, env) {
  const drv = spawn("tauri-driver", WIN ? (process.env.MSEDGEDRIVER ? ["--native-driver", process.env.MSEDGEDRIVER] : []) : ["--native-driver", "/usr/bin/WebKitWebDriver"], { env: { ...base, ...env }, stdio: "ignore", shell: WIN }); await sleep(1500);
  const sid = (await wd("POST", "/session", { capabilities: { alwaysMatch: { "tauri:options": { application: bin } } } })).sessionId;
  const ex = (s, a = []) => wd("POST", `/session/${sid}/execute/sync`, { script: s, args: a });
  const exa = (s, a = []) => wd("POST", `/session/${sid}/execute/async`, { script: s, args: a });
  const waitJs = async (js, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await ex(js); if (v) return v; } catch {} await sleep(300); } return null; };
  const tid = (id) => "document.querySelector(`[data-testid='" + id + "']`)";
  const set = (id, v) => ex(`const e=${tid(id)}; const P=e.tagName==='TEXTAREA'?HTMLTextAreaElement:e.tagName==='SELECT'?HTMLSelectElement:HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype,'value').set.call(e,arguments[0]); e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));`, [v]);
  const click = async (id) => { await waitJs(`return !!${tid(id)}`); await ex(`${tid(id)}.click()`); await sleep(300); };
  return { ex, exa, waitJs, set, click, tid, close: async () => { await wd("DELETE", `/session/${sid}`).catch(() => {}); drv.kill(); await sleep(800); } };
}
const menv = { HOME: X + "/mhome", TRACKIT_MASTER_DIR: X + "/mdata", TRACKIT_E2E_OUT: X + "/out" };
const cenv = { HOME: X + "/chome", XDG_DATA_HOME: X + "/chome/.local/share", LOCALAPPDATA: X.replace(/\//g, WIN ? "\\" : "/") + (WIN ? "\\chome" : "/chome") };
if (PHASE === "setup") {
  fs.rmSync(X, { recursive: true, force: true }); for (const d of ["mhome", "mdata", "out", "chome"]) fs.mkdirSync(`${X}/${d}`, { recursive: true });
  const m = await app(MASTER, menv);
  await m.waitJs(`return !!${m.tid("setup")}`);
  await m.set("pw", PW); await m.set("pw2", PW); await m.ex(`const e=${m.tid("ack")}; if(!e.checked) e.click()`); await m.click("generate");
  ck("Master: key generated on first run", !!(await m.waitJs(`return !!${m.tid("page-dashboard")}`)));
  await m.click("nav-settings"); await m.waitJs(`return !!${m.tid("pubkey")}`);
  const pub = (await m.ex(`return ${m.tid("pubkey")}.innerText`)).trim();
  fs.writeFileSync(X + "/pub.txt", pub); ck("public key exported for the Client build", /^[0-9a-f]{64}$/.test(pub), pub.slice(0, 12) + "…");
  await m.close();
} else {
  const pub = fs.readFileSync(X + "/pub.txt", "utf8");
  // 1. Client (built with Master's PUBLIC key) → activation screen with its device + request code
  let c = await app(CLIENT, cenv);
  ck("Client: locked, shows activation screen", !!(await c.waitJs("return document.querySelector('code') && /TK-/.test(document.querySelector('code').textContent)")));
  const code = (await c.ex("return document.querySelectorAll('code')[0].textContent")).trim();
  const req = (await c.ex("return document.querySelectorAll('code')[1].textContent")).trim();
  ck("Client shows device ID + request code", /^TK(-[0-9A-F]{4}){5}$/.test(code) && req.startsWith("TKR1."));
  const st0 = await c.exa("const d=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke('license_status').then(d)");
  ck("Client build is a RELEASE build (enforced) with a public key configured", st0.buildKind === "release" && st0.enforced && st0.publicKeyConfigured);
  if (WIN) ck("WINDOWS: Client uses the NATIVE hardware identity + DPAPI vault", st0.device.native === true && /dpapi/i.test(st0.vaultKind), `vault=${st0.vaultKind} lowEntropy=${st0.device.lowEntropy}`);
  await c.close();
  // 2. Master (unlock) issues a license from that request code
  const m = await app(MASTER, menv);
  await m.waitJs(`return !!${m.tid("unlock")}`); await m.set("pw", PW); await m.click("unlock-btn"); await m.waitJs(`return !!${m.tid("page-dashboard")}`);
  await m.click("nav-customers"); await m.click("cust-new"); await m.set("c-name", "Cross Shop"); await m.click("c-save"); await sleep(700);
  await m.click("nav-licenses"); await m.click("lic-new");
  await m.ex("const s=document.querySelector(\"[data-testid='n-customer']\"); const o=[...s.options].find(o=>o.text==='Cross Shop'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,o.value); s.dispatchEvent(new Event('change',{bubbles:true}));");
  await m.set("n-req", req); await m.click("n-parse");
  ck("Master parses the Client's request code", !!(await m.waitJs(`return !!${m.tid("n-parsed")}`)));
  await m.click("n-issue"); await m.waitJs(`return !!${m.tid("issued-modal")}`);
  const compact = (await m.ex(`return ${m.tid("issued-compact")}.innerText`)).trim();
  await m.click("export-license"); await sleep(700);
  const lf = fs.readdirSync(X + "/out").find((f) => f.endsWith(".trackit.json"));
  ck("Master exported the license file", !!lf);
  await m.close();
  // 3. Client activates it through its real activation screen (paste) and the app unlocks
  c = await app(CLIENT, cenv);
  await c.waitJs("return !!document.querySelector('textarea')");
  // a license issued for another device must be refused first
  const other = JSON.parse(fs.readFileSync(`${X}/out/${lf}`, "utf8")); other.payload = other.payload.replace(code, "TK-AAAA-BBBB-CCCC-DDDD-EEEE");
  await c.ex("const t=document.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,arguments[0]); t.dispatchEvent(new Event('input',{bubbles:true}));", [JSON.stringify(other)]);
  await sleep(300); await c.ex("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='تفعيل').click()"); await sleep(1000);
  let st = await c.exa("const d=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke('license_status').then(d)");
  ck("Client refuses a tampered license file", !st.check.usable);
  await c.ex("const t=document.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,arguments[0]); t.dispatchEvent(new Event('input',{bubbles:true}));", [compact]);
  await sleep(300); await c.ex("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='تفعيل').click()"); await sleep(1200);
  st = await c.exa("const d=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke('license_status').then(d)");
  ck("Client activates the license issued by the real Master", st.check.usable && st.check.state === "valid" && st.check.payload.customerName === "Cross Shop");
  ck("license is hardware-bound v2 (request code carried the 5 hardware parts)", st.check.payload.v === 2 && !!st.check.payload.hw);
  ck("Client unlocked (activation screen gone)", !!(await c.waitJs("return !document.querySelector('textarea') && document.body.innerText.length>20")));
  await c.close();
  c = await app(CLIENT, cenv); await c.waitJs("return document.body.innerText.length>20"); await sleep(800);
  st = await c.exa("const d=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke('license_status').then(d)");
  ck("Client keeps the activation after restart", st.check.usable);
  await c.close();
  }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
