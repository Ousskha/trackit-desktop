# Trackit → Windows desktop (Tauri 2): audit & migration plan

Status: AUDIT + PLAN ONLY. No existing feature, table or data was touched for this document.

## 1. Audit findings
| Area | Finding | Impact |
|---|---|---|
| Frontend | React 19 + TanStack Router, Vite 8, Tailwind. 17 routes under `_app`, `auth` and `$` are already `ssr:false`. | Fully portable to a WebView. |
| Server code | No `createServerFn`, no API/server routes. `server/node.mjs` only serves static files + SSR shell + (new) security headers. | Nothing to port to Rust for business logic. Server can be dropped in the desktop build. |
| Build output | TanStack Start emits **no `index.html`** (HTML is SSR-rendered from `__root.jsx`). | Tauri needs static files → enable Start **SPA mode** (`spa: { enabled: true }`) to generate a shell, or switch to Router-only Vite config. Main compatibility task. |
| Data | Dexie/IndexedDB `DistribDB`, plain text. Business backup/restore (JSON) already exists. | Works unchanged inside WebView2, **but** the desktop app has a different origin → existing browser data is NOT shared. Migration = export backup in web app → import in desktop (feature exists). |
| Files/PDF | jsPDF + SVG foreignObject rasteriser (works in Chromium/WebView2). Downloads via `<a download>`, print via `window.print`, share via `navigator.share`, WhatsApp via `window.open`. | Downloads → Tauri `dialog.save` + `fs.writeFile`; print → keep `window.print` or Rust print; share/WhatsApp → `opener` plugin (open wa.me / reveal file). ~6 call sites (`doc-pdf.ts`, `backup.ts`, `InvoicePreviewHost`, `History`, `Sales`, `product-image`). |
| Image studio | onnxruntime-web + 54 MB model/wasm in `public/ai`. | Works (WebView2 = Chromium, wasm OK). Needs `wasm-unsafe-eval` in the Tauri CSP. Bundle size +54 MB (acceptable, can ship as resource). |
| Licensing (done) | `core.ts` pure Ed25519; `runtime.ts/store.ts` use WebCrypto+IndexedDB, random install id; Master = Node CLI/UI. | `core.ts`, license format, Master and its tests are **kept**. `store.ts` + install-id replaced by Rust-backed equivalents. |
| Toolchain here | cargo/rustc 1.97 present, crates reachable; no Windows target, no NSIS/WiX. | Code can be written/checked here; **the .exe/.msi must be built on Windows or a free GitHub Actions `windows-latest` runner**. I cannot honestly claim a tested Windows installer from this Linux sandbox. |

## 2. What migrates unchanged / changes / is replaced
- **Unchanged (≈95%)**: all pages, components, locales, Dexie schema and data logic, invoices/tickets/reports, PDF engine, backup/restore, auth/PIN/users, image studio, `core.ts`, Master tool, license tests.
- **Changes (small)**: Vite/Start config → SPA output; file save/share/open-link helpers → Tauri plugins behind one `platform.ts` adapter (web fallback kept, so the web build still works); CSP moved from Node headers to `tauri.conf.json`; remove `server/node.mjs` from the desktop path.
- **Replaced**: device identity (browser random id → Windows hardware id from Rust), local license store (IndexedDB+WebCrypto → Rust, DPAPI-protected file), trusted clock/anti-rollback state.

## 3. Target architecture
```
Trackit Client (Tauri 2)                    Trackit Master (separate project/app)
 ├ WebView2: existing React UI + Dexie       ├ Ed25519 private key: scrypt+AES-GCM file,
 ├ Rust core (src-tauri)                     │  additionally wrapped with Windows DPAPI /
 │   ├ hwid  (device fingerprint)            │  Credential Manager (keyring crate)
 │   ├ license (Ed25519 verify, PUBKEY       ├ customers, issue/renew/suspend/revoke/transfer
 │   │   compiled into the binary)           ├ signed status feed, hash-chained audit log
 │   ├ vault (DPAPI-protected storage)       └ NEVER bundled in the Client installer
 │   └ integrity (self-hash, anti-debug)
 └ commands exposed to JS: license_status, device_code, import_license, …
```
Master stays a separate codebase/installer (can remain the Node tool first, wrapped as its own small Tauri app later). The Client contains only the public key.

## 4. Hardware identification (Windows, reasonably reliable)
Rust collects: `MachineGuid` (HKLM\SOFTWARE\Microsoft\Cryptography), SMBIOS system UUID, motherboard serial, CPU ProcessorId, system-drive volume/disk serial (via `wmi`/registry; `machine-uid` crate as base). Each component is hashed with an app-specific salt → a set of 4 component hashes. Device code (`TK-…`, same format as today) = hash of the stable core (MachineGuid+SMBIOS UUID). The license stores the **component hashes**; verification passes if ≥3 of 4 match (tolerates a disk/NIC/CPU swap, fails on a copied installation). Virtual machines/cloned disks with duplicate IDs are a known weak spot (documented). Replacement = owner-authorised transfer: customer sends new device code → Master issues new signed file (seq+1) → old device blocked when it sees the feed.

## 5. Key & data protection
- **Signing key**: only in Master. At rest: passphrase-encrypted (already) + DPAPI wrapping of the derived unlock material so the file is useless if copied to another PC/user account. Optional: hardware token (YubiKey/TPM-backed) later.
- **Client license store & install state**: written by Rust, encrypted with a key sealed by Windows **DPAPI** (user/machine scope) → copying `%APPDATA%` to another PC fails to decrypt.
- **Encrypted local data (phased)**: (a) now: DPAPI-sealed key + AES-GCM encryption of backups and of sensitive fields (customers' phones/debts amounts optional); (b) later, if required: full-DB encryption by moving Dexie → SQLCipher (Tauri SQL plugin). That is a real data-layer rewrite, so it is **not** part of the first migration; transparent encryption of IndexedDB is not possible. Interim advice: BitLocker.
- Tauri capabilities set to minimum (no shell, limited fs scope), devtools disabled in release, strict CSP, no remote content.

## 6. Tamper protection (honest scope)
Rust: pubkey and license logic compiled into the native binary (not editable JS); release profile (LTO, strip, panic=abort); self-integrity hash of the exe and of the embedded frontend assets checked at startup against a value signed by Master at release time; basic anti-debugger check; Authenticode **code signing** of exe/installer (needs a paid certificate, ~US$100–400/yr; free alternative: unsigned → SmartScreen warnings; Azure Trusted Signing is the cheaper route); updater signatures (Tauri updater minisign, free). Limit: business logic still runs as JS in the WebView, so a skilled attacker with the binary can patch assets/Rust. Defence = signature checks in Rust + integrity + signing + short licence terms + feed checks. No 100% protection.

## 7. Phased migration (each phase builds and leaves the web app working)
0. Backup/tag current project; export test data.
1. **SPA output**: enable Start SPA mode / static build; confirm `dist` runs from a file server; run existing Playwright smoke checks (login, sale, ticket PDF, backup/restore, reports). *Gate: no regressions.*
2. Add `src-tauri` (Tauri 2), window config, CSP, icons (from Trackit logo), single-instance, `platform.ts` adapter (save/open/share/print) with web fallback.
3. Rust modules: `hwid`, `vault`, `license` (reuse same Ed25519 + JSON format; port `checkLicense` to Rust and keep TS `core.ts` for Master/tests; cross-check both with the same test vectors).
4. Switch `runtime.ts` to Tauri commands when running inside Tauri; activation UI, feed/online check, anti-rollback unchanged in behaviour.
5. Master: add hardware-component licence fields, DPAPI wrapping of key; keep current CLI/UI/tests; update license schema `v:2` (v1 still verified).
6. Integrity + hardening + disable devtools; release profile.
7. **Installer**: `tauri build` → NSIS `.exe` (works from one Windows machine/CI, WebView2 bootstrapper embedded for offline PCs) and optional `.msi` (WiX, Windows only). CI workflow on GitHub Actions `windows-latest` (free tier). Optional signing step.
8. Windows QA matrix: Win10/11, offline install, activation, copy to second PC (must fail), hardware change, clock rollback, upgrade install keeps data, desktop import of web backup, PDF/print/share flows, image studio.

## 8. Risks
SPA shell generation with TanStack Start (medium); WebView2 differences for print/share (low–medium); web→desktop data move is manual via backup (medium, must be communicated); duplicate hardware IDs on cloned PCs/VMs (medium); no Windows build/test possible in this sandbox (high until CI/Windows machine is used); code-signing cost (business decision).

## Phase 1 status (done)
SPA output: `npm run build:desktop` → `dist-desktop/client/index.html` + assets (web build `npm run build` unchanged). `npm run serve:desktop` serves it with history fallback (same as Tauri asset protocol). `npm run verify:desktop` checks the bundle. CI base: `.github/workflows/windows-build.yml` (Tauri job present but disabled). Also fixed: backup now includes expenses/loans/loanRepayments/movements; settings live query no longer writes inside liveQuery.

## Phase 2 status (foundation done, Windows CI NOT yet executed)
`src-tauri/` (Tauri 2, dialog/fs/opener plugins, minimal capabilities), `src/lib/platform.ts`, native-compatible confirm/save/print/WhatsApp/share paths with web fallback, `windows-build.yml` with a `tauri` job (NSIS + MSI). See `DESKTOP.md`. The Windows build result is unknown until the workflow runs on GitHub.
