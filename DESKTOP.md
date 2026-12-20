# Trackit Desktop (Tauri 2) — developer notes

Phase 2 foundation. The business app is the existing React bundle; Tauri only wraps it.

## Layout
- `src-tauri/` — Rust shell (dialog, fs, opener plugins; minimal capabilities in `capabilities/default.json`).
- `src/lib/platform.ts` — the only place that knows about Tauri (`confirmAction`, `saveFile`, `openExternal`, `printWindow`, `canShareFiles`). Web fallbacks are the normal browser behaviours.
- `npm run build:desktop` → `dist-desktop/client` (SPA, embedded into the app). `npm run verify:desktop` checks it.
- `master/` (owner tool) is NOT part of the app: `frontendDist` is only `dist-desktop/client`, and `verify:desktop` fails if owner code appears in it.

## Build
Windows installers are built by `.github/workflows/windows-build.yml` (job `tauri`, `windows-latest`): NSIS `.exe` + WiX `.msi`, uploaded as the `trackit-windows-installers` artifact.
Locally on Windows: install Node 22 + Rust (MSVC) + WebView2, then `npm ci && npm run tauri build`.
Dev: `npm run tauri dev`.

## Current status / limits
- Licensing (Phase 3A): enforcement is decided at **compile time** by `TRACKIT_BUILD_KIND` (`release` | `unlicensed-test`).
  `release` (the default for `tauri build`) FAILS to build unless `TRACKIT_PUBKEY` is a 64-hex Ed25519 *public* key.
  `unlicensed-test` builds are labelled (window title, red banner, installer name `Trackit UNLICENSED-TEST`) and must never be shipped.
  There is no env/JS switch to disable enforcement in a release build (`VITE_TRACKIT_ENFORCE` was removed).
- Print, share and Save-as dialogs on Windows/WebView2 are implemented but not yet tested on Windows.
