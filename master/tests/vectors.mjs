// Runs the shared signed vectors through the TypeScript core (the Rust core runs the same file).
import fs from "node:fs";
import { checkLicense } from "../../src/lib/license/core.ts";
const v = JSON.parse(fs.readFileSync(process.argv[2] || "crates/trackit-license/tests/vectors.json", "utf8"));
let bad = 0;
for (const c of v.cases) {
  const r = checkLicense({ license: c.license, publicKeyHex: v.public_key, deviceCode: c.device_code, deviceParts: c.device_parts, now: c.now, feed: c.feed, lastSeen: c.last_seen, lastOnlineOk: c.last_online_ok ?? undefined });
  const ok = r.state === c.expect_state && r.usable === c.expect_usable;
  if (!ok) bad++;
  console.log(ok ? "PASS" : "FAIL", "vector:", c.name, ok ? "" : `(got ${r.state}, want ${c.expect_state})`);
}
console.log(`\n${v.cases.length - bad}/${v.cases.length} vectors passed (TypeScript core)`);
process.exit(bad ? 1 : 0);
