#!/usr/bin/env node
// Run:  node --experimental-strip-types master/cli.mjs <command>
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Master } from "./lib.mjs";

const m = new Master();
const [cmd, ...rest] = process.argv.slice(2);
const opt = (n, d) => { const i = rest.indexOf("--" + n); return i >= 0 ? rest[i + 1] : d; };

function askHidden(q) {
  return new Promise((res) => {
    if (process.env.TRACKIT_MASTER_PASS) return res(process.env.TRACKIT_MASTER_PASS);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, (a) => { rl.close(); process.stdout.write("\n"); res(a); });
  });
}
const out = (o) => console.log(typeof o === "string" ? o : JSON.stringify(o, null, 2));
const saveDoc = (doc, name) => { fs.mkdirSync("master/out", { recursive: true }); const f = path.join("master/out", name); fs.writeFileSync(f, Master.toFileText(doc)); return f; };

const help = `Trackit MASTER
  init                                  create owner keypair (prints PUBLIC key for VITE_TRACKIT_PUBKEY)
  pubkey                                print public key
  serve [--port 5400]                   owner web UI on http://127.0.0.1:5400
  customer add --name N [--phone P --email E]
  customer list
  issue --customer C --device TK-.. [--device ..] [--duration annual|monthly|quarterly|semiannual|permanent|<days>]
        [--max N] [--features sales,stock,..] [--feed URL] [--online-days N] [--grace N]
  renew --license L --duration D | suspend|resume|revoke --license L
  transfer --license L --from OLD --to NEW | add-device --license L --device NEW
  list [--status active|expired|suspended|revoked] [--q text]
  feed                                  write signed status feed (master/out/feed.json) to host online
  package --license L                   zip: license file + info sheet
  audit | audit-verify | backup --to DIR`;

async function main() {
  if (!cmd || cmd === "help") return out(help);
  if (cmd === "init") {
    const p1 = await askHidden("New passphrase (>=10 chars): "); const p2 = await askHidden("Repeat: ");
    if (p1 !== p2) throw new Error("passphrases differ");
    const pub = m.init(p1);
    return out(`Initialized.\nPUBLIC KEY (put in .env.production as VITE_TRACKIT_PUBKEY=${pub}):\n${pub}\nBACK UP master/data/ (key is encrypted). Losing it = no more licenses can be issued.`);
  }
  if (!m.initialized) throw new Error("run init first");
  if (cmd === "pubkey") return out(m.publicKey);
  m.unlock(await askHidden("Passphrase: "));
  const sub = rest[0] && !rest[0].startsWith("--") ? rest.shift() : null;
  switch (cmd) {
    case "serve": { const { serve } = await import("./server.mjs"); return serve(m, Number(opt("port", 5400))); }
    case "customer": return out(sub === "add" ? m.addCustomer({ name: opt("name"), phone: opt("phone", ""), email: opt("email", "") }) : Object.values(m.load().customers));
    case "issue": {
      const devices = rest.flatMap((a, i) => (a === "--device" ? [rest[i + 1]] : []));
      const d = opt("duration", "annual");
      const r = m.issue({ customerId: opt("customer"), duration: /^\d+$/.test(d) ? Number(d) : d, devices, maxDevices: Number(opt("max", devices.length || 1)), features: opt("features") ? opt("features").split(",") : undefined, feedUrl: opt("feed", ""), onlineCheckDays: opt("online-days") ? Number(opt("online-days")) : null, graceDays: Number(opt("grace", 30)) });
      return out({ licenseId: r.license.licenseId, file: saveDoc(r.doc, `${r.license.licenseId}.trackit.json`) });
    }
    case "renew": case "suspend": case "resume": case "revoke": case "transfer": case "add-device": {
      const id = opt("license"); const d = opt("duration", "annual");
      const r = cmd === "renew" ? m.renew(id, /^\d+$/.test(d) ? Number(d) : d) : cmd === "suspend" ? m.suspend(id) : cmd === "resume" ? m.resume(id) : cmd === "revoke" ? m.revoke(id) : cmd === "transfer" ? m.transfer(id, opt("from"), opt("to")) : m.addDevice(id, opt("device"));
      return out({ licenseId: id, seq: r.license.seq, status: r.license.status, file: saveDoc(r.doc, `${id}.seq${r.license.seq}.trackit.json`), note: "Send the new file to the customer and/or publish a fresh feed." });
    }
    case "list": return out(m.list({ status: opt("status"), q: opt("q") }).map((l) => ({ id: l.licenseId, customer: l.customerName, status: l.effective, expires: l.expiresAt ? new Date(l.expiresAt).toISOString().slice(0, 10) : "permanent", devices: l.devices.length + "/" + l.maxDevices, seq: l.seq })));
    case "feed": return out({ file: saveDoc(m.buildFeed(), "feed.json") });
    case "package": { const f = path.join("master/out", opt("license") + ".zip"); fs.mkdirSync("master/out", { recursive: true }); fs.writeFileSync(f, m.exportPackage(opt("license"))); return out({ file: f }); }
    case "audit": return out(m.readAudit());
    case "audit-verify": return out(m.verifyAudit());
    case "backup": return out(m.backup(opt("to")) ?? "done");
    default: return out(help);
  }
}
main().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
