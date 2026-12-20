# Trackit Client — Windows validation & security notes (Phase 3A review)

## What has / has not been validated
| Item | Status |
|---|---|
| Rust core, Ed25519, hardware matching, service logic | **Tested on Linux** (`cargo test -p trackit-license`, vectors shared with Node/TS) |
| Real Tauri app activation E2E (UI + Master-issued licenses) | **Tested on Linux/WebKitGTK** via tauri-driver (`e2e/client-activation.e2e.mjs`) |
| Windows compilation (`cfg(windows)` code), registry/SMBIOS reads, DPAPI, WebView2, installers | **NOT validated** until the `windows-build` workflow has actually run green on `windows-latest` |

The Linux E2E uses the portable AES-GCM vault (`vault_kind = aes-dev`) and `/etc/machine-id` (`native=false`); it proves the
logic and UI, not DPAPI or Windows identity. The Windows-only tests are in `crates/trackit-license/tests/service.rs`
(`dpapi_round_trip_and_entropy_binding`, `dpapi_vault_full_lifecycle_with_real_license`, `windows_device_identity_is_native_and_stable`).

## Hardware matching (v2 licenses)
Slots: `machine_guid, smbios_uuid, board, cpu, disk` → each hashed (`sha256("trackit-hw:slot:"+normalised)[..16]`).
* Normalisation (one function, before hashing): trim, lowercase, strip `{}`, collapse whitespace.
* Not identifiers (slot left empty, never counted as a match): blank, vendor placeholders ("To be filled by O.E.M.", "Default string"…),
  all-zero/all-F/one-repeated-character values, and a baseboard with no real serial (product name alone is shared by every unit of a model).
* A match needs **≥ 3 equal, non-empty parts** AND, if the license recorded a hardware anchor (SMBIOS UUID or baseboard), **at least one anchor still matching**.
  Anchors are the only identifiers that do not travel with a cloned disk image.
* Tolerated: replacing disk (+Windows reinstall → new MachineGuid), RAM, GPU, CPU (guid/uuid/board/disk remain), adding peripherals.
* Not tolerated (needs a transfer from the owner): replacing the motherboard (UUID and board both change), or moving the install to another PC.
* v1 licenses (exact device code) keep working unchanged.

### Limitations (honest)
* Virtual machines: UUID/board may be absent or identical across clones; `lowEntropy` is reported. A **cloned VM** (same UUID, disk, MachineGuid)
  is indistinguishable from the original — hardware binding cannot stop that. Online feed checks + per-license device limits are the mitigation.
* The processor ID is model-level, not unique per chip; it only supports the 3-of-5 threshold, never an anchor.
* The system volume serial changes on reformat/clone-restore.
* A local attacker with admin rights and a debugger can patch the binary (addressed by Phase 3D, not here).

## DPAPI vault & recovery
* File: `%LOCALAPPDATA%\Trackit\license.vault`, `CryptProtectData` (user scope) with device-derived entropy. Corrupted, truncated, empty,
  missing, or undecryptable data ⇒ treated as **not activated** (app locked; no crash, no data loss of business data).
* Recovery after Windows user/profile change, DPAPI master-key loss, OS reinstall or moving the disk to another PC: the vault cannot be
  decrypted → the customer re-imports the **same license file** (it is signed, so it is not secret) on the activation screen. If the device
  identity changed (new MachineGuid/hardware), the owner issues a transfer/new license from Trackit Master.
* Business data (IndexedDB) is independent of the vault; losing the vault never deletes sales/stock data.
