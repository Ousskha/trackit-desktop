> **Legacy reference tool.** The real owner application is now **Trackit Master (Tauri desktop)** in `master-app/` — see `docs/MASTER.md`.
> This Node engine is kept only as a reference implementation and for cross-checking signatures (`npm run test:license`).
> It must not be used to hold the production key and is not distributed.

# Trackit MASTER (owner tool) — setup, operation, security report

**Never give this folder (`master/`) or `master/data/` to customers.** The customer build (`npm run build`) does not import anything from `master/`; test 8 checks the bundle for owner code.

## 1. One-time owner setup (free, offline, on YOUR computer)
```bash
npm install
npm run master -- init          # asks for a passphrase (>=10 chars), creates the Ed25519 keypair locally
```
It prints the **public key**. Put it in `.env.production` (`VITE_TRACKIT_PUBKEY=...`, see `.env.production.example`).
The private key is stored only as `master/data/owner-key.enc.json` (scrypt N=2^15 + AES-256-GCM). **Back up `master/data/` (see §4).**
If you lose the key or passphrase you cannot issue/renew licenses; if the key leaks, anyone can mint licenses → rotate: new `init`, new build, re-issue.

## 2. Build & deploy the Client edition (same build for all customers)
```bash
npm run build                    # production → licensing enforced, activation screen shown
PORT=5301 node server/node.mjs   # serves with CSP / X-Frame-Options / nosniff headers
```
Any static/Node host works (VPS, Netlify, Cloudflare Pages, Pages-on-GitHub: all free tiers). Customers install it as a PWA/bookmark or you host it on their LAN.
Dev (`npm run dev`) has enforcement OFF. Recommended: HTTPS hosting, and serve the app from your own domain.

## 3. Daily workflow
1. Customer opens Trackit → activation screen shows **device code** `TK-XXXX-…` (copy button) → sends it to you.
2. `npm run master -- customer add --name "Epicerie Atlas"`, then
   `npm run master -- issue --customer C-XXXX --device TK-… --duration annual --max 1 [--features sales,stock] [--feed https://you.example/feed.json] [--online-days 30 --grace 15]`
   → `master/out/L-….trackit.json`. Or use the web UI: `npm run master -- serve` → http://127.0.0.1:5400 (localhost only, passphrase login, lockout after 5 failures).
3. `package --license L-…` → zip with license file, compact text and an info sheet (installer is the shared one).
4. Customer imports the file (or pastes the compact text). Done — works fully offline.
5. Renew / suspend / resume / revoke / transfer / add-device / list / filter / history: CLI (`npm run master`) or UI. Each produces a new signed file (higher `seq`).
6. `feed` → `master/out/feed.json`: signed status list. Upload it to any static URL that licenses reference (`--feed`). Online clients fetch it and learn about **revoke / suspend / renew / device transfer**.

## 4. Backup & recovery
`npm run master -- backup --to /safe/place` copies `owner-key.enc.json`, `db.json`, `audit.log` (key stays encrypted; keep the passphrase separately, e.g. password manager + paper). Restore = copy the files back into `master/data/`. `audit-verify` checks the log chain after restoring.

## 5. What is enforced where
- **Signature (Ed25519)** over the exact payload bytes: change expiry, features, devices, customer, limits → fails (tests 3a–3d).
- **Device binding**: client generates a random install id (kept AES-GCM-encrypted in its own IndexedDB `trackit_lic`, not in business backups/reset); device code = SHA-256 of it. A license lists authorised codes; max devices enforced at issue time; other installs reject it (test 2).
- **Transfer**: only the owner can re-bind (needs private key) — new signed file; old device loses access once it sees a feed (test 7).
- **Expiry / permanent / grace / online-check** and **clock rollback** (highest-seen time stored; rollback > 10 min locks) — tests 4, 5, 5b.
- **Revocation / suspension / renewal** via signed feed; forged feed ignored (6, 6b, 6c).
- **Module permissions**: sidebar hides unlicensed modules *and* the route renders a "not in license" panel instead of the page.
- **Owner tool isolation**: separate folder, never bundled; Master UI binds 127.0.0.1, Host/Origin checked, CSP; audit log is a hash chain + HMAC keyed from the passphrase (tampering detected, test 11).
- **Hardening**: security headers + CSP on the Node server; no hard-coded credentials; no sourcemaps in prod build.

## 6. Security test report
Run `npm run build && npm run test:license` → 21 checks (spec scenarios 1–12). Also done end-to-end in a real Chromium against a production build: gate blocks the app; wrong-device license rejected; tampered license rejected; valid license unlocks and persists across reload; same file on a second browser profile (other install id) rejected; no console errors/CSP violations.
Not covered by automatic tests: Safari/iOS, real-world multi-device flows, UI-level per-module lock screens while logged into a business account.

## 7. Honest limitations (no software is 100% protected)
1. **Browser app ≠ true hardware binding.** A web app cannot read CPU/disk/MAC. The "fingerprint" is a random per-browser-profile id. Copying the whole browser profile/IndexedDB, or someone with DevTools access, can clone an installation. It stops *copying the license file* and casual sharing, not a determined local attacker. True hardware binding needs a desktop wrapper (Tauri/Electron) — recommended next step, using the same `core.ts`.
2. **Client code is inspectable.** A skilled attacker can patch the JS bundle to skip the gate. Signatures stop forging *licenses*, not patching *code*. Mitigations: minified build, CSP, serving from your own domain, code signing for any desktop wrapper (needs a paid certificate — optional), periodic feed checks.
3. **Offline licenses can't be revoked remotely.** A permanently offline machine keeps working until expiry (or until it sees a feed). Use short durations + `--online-days/--grace` for customers you want tight control over.
4. **Clock rollback** is detected only if the app ran with a later clock before; a fresh install with a wrong clock sees the licence issue date as the floor.
5. **Owner key = whole system.** Protect the passphrase and backups; there's no recovery without them.
6. Dev builds have enforcement off; never deploy those.
7. Business data (IndexedDB `DistribDB`) is not encrypted at rest (unchanged); OS-level disk encryption is advised.
