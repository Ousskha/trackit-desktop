# Trackit on Windows - build, install, go live

## FASTEST: build in the cloud with GitHub Actions (no Windows PC needed)
Workflow: `.github/workflows/windows-installers.yml` (no secrets used, no token needed by the workflow).
1. Put the project in a **private** GitHub repository (the ZIP content at the repo root, including the `.github` folder).
2. Repo -> **Actions** tab -> **windows-installers** -> **Run workflow** -> keep `client_kind = test` -> **Run workflow**. (Works from the GitHub mobile website.)
3. Wait ~15-25 min. Open the finished run -> **Artifacts** -> download **trackit-windows-installers** (a ZIP with the Master installers (.exe + .msi), the Client installers (.exe + .msi) and `SHA256SUMS.txt`).
4. When your production PUBLIC key exists (from Master): repo -> Settings -> Secrets and variables -> Actions -> **Variables** (not Secrets) -> add `TRACKIT_PUBKEY` = the 64-hex public key; run the workflow again with `client_kind = release`.
Notes: the Master private key is never created in CI. A `test` Client has its own app id (`com.trackit.client.unlicensedtest`), so its data is separate from the release Client: use the in-app Backup/Restore to move data. Installers are unsigned (SmartScreen warns -> "More info -> Run anyway").

(The local PowerShell route below does the same thing on your own PC.)

Nothing here needs a GitHub token. Nothing here needs a private key typed anywhere.
Windows installers can only be produced on Windows, so this is a 3-step procedure on your PC.

## 0. One-time prerequisites (PowerShell as normal user)
```
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
rustup default stable-msvc
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```
Reopen PowerShell afterwards. WebView2 is already in Windows 10/11 (Edge). Unzip the project, `cd` into it.

## 1. Use Trackit TODAY (test build)
```
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Mode Test
```
Installer appears in `release-out\`. It runs without a license and shows a red "UNLICENSED-TEST" banner.
Fine for your own daily use and for checking your data; do not hand it to customers.

## 2. Build Trackit Master (owner app) and create YOUR production key
```
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Mode Master
```
Install `MASTER-owner-only-*.exe` (or the .msi) from `release-out\`.
Production-key procedure (you do this yourself, inside Master; nobody else generates it):
1. First launch -> choose a strong owner password (12+ chars, 3 character types). Master creates the Ed25519 key and seals it with Windows DPAPI.
2. Immediately: Settings -> Backup -> export `.tkmbackup` with a DIFFERENT strong password.
3. Copy the backup to 2 places (USB key + another PC/cloud). Store the backup password separately (password manager + paper).
4. Test it once: restore the backup on a spare Windows user/PC and check the public key is identical.
5. Copy the PUBLIC key (64 hex) shown in Master. That is the only value that goes to the Client.
Losing the private key AND every backup = no new licenses can ever be issued for that Client build. Keep backups.

## 3. Build the real Client with your public key
```
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Mode Release -PubKey <your 64-hex public key>
```
Install `CLIENT-RELEASE-*.exe`, open it: it shows the Device code and request code (TKR1...). In Master: Customers -> add customer -> Issue license from that request code -> give the license text/file to the customer -> paste/import in the Client.
Never build `-Mode Release` with a key you created only to test.

## First run checklist (5 minutes, on the machine)
- Install -> starts -> create/login user -> add a product, make a sale, close app, reopen: data still there.
- Catalogue PDF: sidebar -> "Catalogue PDF" -> Generate -> save and open the PDF; Print opens the Windows print dialog.
- Release build: activate license, restart, still valid. Try a license from a different PC: must be refused.
- Arabic RTL and French LTR (Settings -> language).
If anything fails, send `release-out\build-report.txt` and the error text.

## Data safety
Client data lives in the app's WebView2 profile (IndexedDB) under `%LOCALAPPDATA%\com.trackit.client`. Use the in-app Backup before upgrading; installers upgrade in place and keep that folder.
