# Trackit Master — owner control center

A **separate Windows desktop application** (Tauri 2) for the owner. Own identifier `com.trackit.master`, own installer
(`Trackit Master_x.y.z_x64-setup.exe` / `.msi`), own data folder `%LOCALAPPDATA%\TrackitMaster`, own UI (Arabic RTL / French).
It is **never** shipped to customers. Trackit Client (`com.trackit.client`) contains only the public verification key.

Code: `crates/trackit-master-core` (all logic, no UI), `master-app/` (Tauri shell + React UI).
The old Node tool in `master/` is kept only as a **reference implementation and cross-check** (its 21 tests + vectors still run); it is not the product.

## What the owner can do (all wired to real commands)
Dashboard & statistics · customers (add/edit/delete) · licenses (issue with duration/expiry date, device limit, modules, feed URL, online-check days)
· renew · suspend / resume · revoke (final) · transfer to a new device · add/remove device · request-code import (`TKR1…`, enables hardware-bound v2)
· devices registry · signed feed export/preview · tamper-evident audit log with integrity check · encrypted backup · backup test · restore · change password · auto-lock · language.

## Private key lifecycle (production)
1. **Generate only on your own Windows PC**, inside Trackit Master (first-run screen). Never in a sandbox, `/tmp`, CI or GitHub Actions.
2. The Ed25519 seed comes from the OS CSPRNG. At rest it is protected by **two layers**: Argon2id(owner password, 64 MiB, t=3) → AES-256-GCM,
   and the whole file is sealed again with **Windows DPAPI** (current user). Password policy: ≥ 12 chars, 3 of 4 character classes.
3. In memory only while unlocked; zeroized on lock. Auto-lock after N idle minutes (default 10). 5 wrong passwords ⇒ progressive lock-out (5 s … 5 min, persisted).
4. The key is **never returned to the web view** (no command exposes it) and the web view has no file-system, shell or opener permission; dialogs and file I/O run in Rust.
5. **Immediately create an encrypted backup** (Backup page). Its password must differ from the owner password. Store the `.tkmbackup` in two places off this PC.
6. **Test the backup** (Backup page → “test a backup file”) and, ideally, restore it once on a second PC/user before relying on it.
7. Copy the **public** key (Settings) into the GitHub *repository variable* `TRACKIT_PUBKEY` (a variable, not a secret). Only then build/distribute the Client Release.

### Recovery (computer lost, Windows reinstalled, different Windows user)
DPAPI keys die with the Windows profile, so the local key file becomes unreadable (“storage unreadable” on the unlock screen).
Install Trackit Master on the new installation (move the old `%LOCALAPPDATA%\TrackitMaster` aside — do not delete it), open it, choose
**Restore from a backup**, select the `.tkmbackup`, enter its password and choose a new owner password. The public key is unchanged, so **existing Client
builds and issued licenses keep working**. Restore refuses to run where a key already exists. **Without the backup file and its password the key is unrecoverable**
— no one (including Anthropic or the developer) can recover it.

### What a backup contains
Private key + customers/licenses database + audit log, encrypted with AES-256-GCM under an Argon2id key derived from the backup password. Its header only shows the public key and creation time.

## Hybrid licensing & the limits of revocation
Activation and verification are always offline (Ed25519). The signed `feed.json` (export from Master → publish on any free static host, e.g. GitHub Pages)
carries renewals, suspensions, revocations and device transfers; the Client applies it only if the signature verifies and it is newer than the last one.
**Limit:** a device that never goes online cannot learn about a revocation/suspension; it keeps working until the license expires or its
“online check every N days” + grace period elapses. Use short licenses and an online-check interval for customers who must be revocable. A future
Cloudflare Worker status service can replace the static feed without changing the license format.

## Hardware binding
v2 licenses store 5 hardware hashes; matching needs ≥ 3 and one hardware anchor (SMBIOS UUID or board). See `docs/WINDOWS_VALIDATION.md`.

## Validation status
Linux-tested: core logic (`cargo test -p trackit-master-core`), Master UI E2E over WebDriver, Master→Client cross-app activation, Rust-signed ⇄ TypeScript-verified parity.
**Not validated until the `windows-build` workflow has run green:** Windows compilation, DPAPI, WebView2, NSIS/MSI installers.
