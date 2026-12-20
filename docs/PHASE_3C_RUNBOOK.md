# Phase 3C — Windows validation runbook

**Status: NOT executed.** The sandbox has no GitHub account/token and no Windows machine, so nothing below counts as validated until it is run.

## What I need from you (no token, no private key — ever)
Pick ONE:
1. **GitHub Actions (preferred)** — create a private GitHub repository, push this project, open *Actions → windows-build → Run workflow* (`build_kind = unlicensed-test`).
   Send me the run link or the downloaded logs/artifacts. Optionally connect GitHub in claude.ai settings (account connection, not a token) so I can read the run myself.
2. **Local script** — on your Windows PC (Rust MSVC + Node 22): `powershell -ExecutionPolicy Bypass -File scripts\windows-validate.ps1`, then send `windows-validation-report.txt`.
3. **Manual checklist** below on a Windows PC using the installers.

Do **not** set `TRACKIT_PUBKEY` yet and do **not** run the `release` job: no permanent key exists, and test keys must never reach a release.

## What the workflow validates (when it runs)
| Job | Checks |
|---|---|
| rust-tests | `cargo test` on Windows: DPAPI round-trip/entropy, DPAPI vault lifecycle with a real license, native hardware identity, **Master DPAPI key store** (corrupt/blob/backup→restore) |
| js-tests / master-parity | TS engine + vectors; signatures from the Rust Master verified by the TS Client core |
| windows-e2e | Real apps over WebDriver/WebView2: Master first-run, **key file is a DPAPI blob**, lock/unlock, customers, issue/renew/suspend/revoke/transfer, feed, backup (+wrong/identical passwords), restore on a fresh install, AR RTL / FR LTR; then Master→Client: hardware-bound v2 license, Client native identity + DPAPI vault, tampered license refused, activation survives restart |
| master-build | NSIS + MSI installers; **silent install → launch → stays running → uninstall** smoke test |
| test-build | UNLICENSED-TEST Client installers + separation check |

## Manual checklist (Windows)
- [ ] Install Trackit Master (NSIS), first run → generate TEST key (password ≥12) → dashboard shows "no backup" warning.
- [ ] `%LOCALAPPDATA%\TrackitMaster\owner-key.v2.vault` exists and starts with bytes `01 00 00 00 D0 8C 9D DF` (DPAPI header).
- [ ] Lock / wrong password ×5 → lock-out message; correct password after the wait unlocks.
- [ ] Customer → license (paste the Client request code) → export file → Client Import → unlocks; restart Client → still unlocked.
- [ ] Renew / suspend / resume / transfer / revoke; export feed; Client "Verify now" with the feed hosted on any https static URL.
- [ ] Backup (different password) → corrupt one byte → "test a backup file" must fail → restore on another Windows user/PC works and public key is identical.
- [ ] Switch language AR ⇄ FR: layout flips RTL/LTR, no clipped text.
- [ ] Client: Settings → License shows customer/expiry; wrong-device and forged licenses rejected.

## Known gaps until executed
Windows compile of `cfg(windows)` code, DPAPI, native hardware reads, WebView2 behaviour, NSIS/MSI packaging and the msedgedriver bootstrap step (written from the Tauri docs, never run) are all unverified.

> Superseded for daily use by `docs/WINDOWS_RELEASE.md` + `scripts/build-windows.ps1`.
