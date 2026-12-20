//! Runs ONLY on Windows (CI `windows-latest`): the real DPAPI-protected key store.
#![cfg(windows)]
use trackit_license::vault::default_protector;
use trackit_master_core::crypto::KDF_TEST;
use trackit_master_core::*;

#[test]
fn dpapi_key_store_lifecycle() {
    let d = tempfile::tempdir().unwrap();
    let mk = || Master::new(d.path().to_path_buf(), default_protector(), KDF_TEST);
    let mut m = mk();
    let pubkey = m.generate("Owner-Pass-2026!x").unwrap();
    assert_eq!(m.state().protector, "windows-dpapi");
    let raw = std::fs::read(d.path().join("owner-key.v2.vault")).unwrap();
    assert!(!String::from_utf8_lossy(&raw).contains(&pubkey), "DPAPI layer hides even the public key file contents");
    drop(m);
    let mut m = mk();
    assert!(m.initialized());
    m.unlock("Owner-Pass-2026!x").unwrap();
    assert_eq!(m.unlock("x").is_err(), true);
    // corrupted DPAPI blob → storage_unreadable (never regenerates)
    m.lock();
    let mut bad = raw.clone(); let n = bad.len() / 2; bad[n] ^= 0xFF;
    std::fs::write(d.path().join("owner-key.v2.vault"), bad).unwrap();
    assert_eq!(mk().unlock("Owner-Pass-2026!x").unwrap_err().code, "storage_unreadable");
    assert_eq!(mk().generate("Owner-Pass-2026!x").unwrap_err().code, "already_initialized");
    // backup made before corruption restores on a "new machine" directory
    std::fs::write(d.path().join("owner-key.v2.vault"), raw).unwrap();
    let mut m = mk();
    m.unlock("Owner-Pass-2026!x").unwrap();
    let bk = m.export_backup("Owner-Pass-2026!x", "Backup-Pass-2026!y").unwrap();
    let d2 = tempfile::tempdir().unwrap();
    let mut n = Master::new(d2.path().to_path_buf(), default_protector(), KDF_TEST);
    assert_eq!(n.restore_backup(&bk, "Backup-Pass-2026!y", "Fresh-Owner-Pass-1!x").unwrap(), pubkey);
}
