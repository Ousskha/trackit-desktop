//! Service + vault behaviour (uses the portable AES vault; the DPAPI vault is exercised on Windows CI).
use serde::Deserialize;
use trackit_license::core::SignedDoc;
use trackit_license::hw::DeviceIdentity;
use trackit_license::service::{BuildKind, ImportError, LicenseService};
use trackit_license::vault::{AesProtector, Vault};
use trackit_license::LicenseState;

#[derive(Deserialize)]
struct Pair { device_code: String, now: i64, old: SignedDoc, new: SignedDoc }
#[derive(Deserialize)]
struct FeedCase { license: SignedDoc, feed: SignedDoc, device_code: String, now: i64 }
#[derive(Deserialize)]
struct Extra { seq_pair: Pair, feed_revoke: FeedCase, feed_older: SignedDoc }
#[derive(Deserialize)]
struct V { public_key: String, cases: Vec<serde_json::Value>, extra: Extra }

fn vectors() -> V { serde_json::from_str(include_str!("vectors.json")).unwrap() }
fn doc_of(v: &V, name: &str) -> SignedDoc {
    serde_json::from_value(v.cases.iter().find(|c| c["name"] == name).unwrap()["license"].clone()).unwrap()
}
fn text(d: &SignedDoc) -> String { serde_json::to_string(d).unwrap() }
fn dev(code: &str) -> DeviceIdentity { DeviceIdentity { code: code.into(), parts: vec![], native: false, low_entropy: true } }
fn svc(dir: &std::path::Path, v: &V, device: &str, kind: BuildKind) -> LicenseService {
    let vault = Vault::new(dir.to_path_buf(), Box::new(AesProtector), device.as_bytes().to_vec());
    LicenseService::new(vault, dev(device), &v.public_key, kind)
}
fn vec_code(v: &V, name: &str) -> String { v.cases.iter().find(|c| c["name"] == name).unwrap()["device_code"].as_str().unwrap().to_string() }

#[test]
fn fresh_install_is_not_activated_and_release_is_enforced() {
    let v = vectors(); let d = tempfile::tempdir().unwrap();
    let s = svc(d.path(), &v, &vec_code(&v, "v1 valid"), BuildKind::Release).status(1);
    assert_eq!(s.check.state, LicenseState::NotActivated);
    assert!(s.enforced && s.public_key_configured);
}

#[test]
fn import_activates_persists_and_survives_restart() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let code = vec_code(&v, "v1 valid");
    let now = v.extra.seq_pair.now;
    let s = svc(d.path(), &v, &code, BuildKind::Release);
    let c = s.import_text(&text(&doc_of(&v, "v1 valid")), now).unwrap();
    assert!(c.usable);
    drop(s);
    let again = svc(d.path(), &v, &code, BuildKind::Release); // "restart"
    assert!(again.status(now + 1000).check.usable);
}

#[test]
fn compact_license_text_is_accepted() {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let code = vec_code(&v, "v1 valid");
    let compact = format!("TRACKIT-LIC-1.{}", URL_SAFE_NO_PAD.encode(text(&doc_of(&v, "v1 valid"))));
    assert!(svc(d.path(), &v, &code, BuildKind::Release).import_text(&compact, v.extra.seq_pair.now).unwrap().usable);
}

#[test]
fn license_for_another_device_is_rejected_and_not_stored() {
    let v = vectors(); let d = tempfile::tempdir().unwrap();
    let other = vec_code(&v, "v1 other device");
    let s = svc(d.path(), &v, &other, BuildKind::Release);
    assert_eq!(s.import_text(&text(&doc_of(&v, "v1 valid")), v.extra.seq_pair.now).err(), Some(ImportError::Rejected(LicenseState::WrongDevice)));
    assert_eq!(s.status(v.extra.seq_pair.now).check.state, LicenseState::NotActivated);
}

#[test]
fn tampered_and_garbage_files_are_rejected() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let code = vec_code(&v, "v1 valid");
    let s = svc(d.path(), &v, &code, BuildKind::Release); let now = v.extra.seq_pair.now;
    let mut t = doc_of(&v, "v1 valid"); t.payload = t.payload.replace("\"seq\":1", "\"seq\":1 ");
    assert_eq!(s.import_text(&text(&t), now).err(), Some(ImportError::Rejected(LicenseState::BadSignature)));
    assert_eq!(s.import_text("hello", now).err(), Some(ImportError::Unreadable));
    assert_eq!(s.import_text("{\"trackit\":2}", now).err(), Some(ImportError::Unreadable));
}

#[test]
fn older_document_for_same_license_is_refused() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let p = &v.extra.seq_pair;
    let s = svc(d.path(), &v, &p.device_code, BuildKind::Release);
    s.import_text(&text(&p.new), p.now).unwrap();
    assert_eq!(s.import_text(&text(&p.old), p.now).err(), Some(ImportError::Older));
    assert!(s.import_text(&text(&p.new), p.now).is_ok(), "re-importing the same version is fine");
}

#[test]
fn feed_revokes_and_stale_feed_is_refused() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let f = &v.extra.feed_revoke;
    let s = svc(d.path(), &v, &f.device_code, BuildKind::Release);
    s.import_text(&text(&f.license), f.now).unwrap();
    assert!(s.status(f.now).check.usable);
    s.apply_feed(f.feed.clone(), f.now).unwrap();
    assert_eq!(s.status(f.now).check.state, LicenseState::Revoked);
    assert_eq!(s.apply_feed(v.extra.feed_older.clone(), f.now), Err("stale"), "an older feed must not undo a revocation");
    assert_eq!(s.status(f.now).check.state, LicenseState::Revoked);
}

#[test]
fn forged_feed_is_refused() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let f = &v.extra.feed_revoke;
    let s = svc(d.path(), &v, &f.device_code, BuildKind::Release);
    let mut forged = f.feed.clone(); forged.payload = forged.payload.replace("revoked", "active");
    assert_eq!(s.apply_feed(forged, f.now), Err("invalid"));
}

#[test]
fn clock_rollback_is_detected_after_use() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let p = &v.extra.seq_pair;
    let s = svc(d.path(), &v, &p.device_code, BuildKind::Release);
    s.import_text(&text(&p.new), p.now).unwrap();
    let day = 86_400_000;
    assert!(s.status(p.now + 10 * day).check.usable);
    assert_eq!(s.status(p.now + day).check.state, LicenseState::ClockRollback);
    // clearing the license must not reset the clock floor
    s.remove();
    s.import_text(&text(&p.new), p.now + 10 * day).unwrap();
    assert_eq!(s.status(p.now + day).check.state, LicenseState::ClockRollback);
}

#[test]
fn vault_copied_to_another_machine_is_useless() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let p = &v.extra.seq_pair;
    svc(d.path(), &v, &p.device_code, BuildKind::Release).import_text(&text(&p.new), p.now).unwrap();
    let thief = svc(d.path(), &v, &vec_code(&v, "v1 other device"), BuildKind::Release); // same file, different device entropy
    assert_eq!(thief.status(p.now).check.state, LicenseState::NotActivated);
}

#[test]
fn tampered_vault_file_is_treated_as_absent() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let p = &v.extra.seq_pair;
    svc(d.path(), &v, &p.device_code, BuildKind::Release).import_text(&text(&p.new), p.now).unwrap();
    let f = d.path().join("license.vault");
    let mut b = std::fs::read(&f).unwrap(); let n = b.len(); b[n / 2] ^= 0x55; std::fs::write(&f, b).unwrap();
    assert_eq!(svc(d.path(), &v, &p.device_code, BuildKind::Release).status(p.now).check.state, LicenseState::NotActivated);
}

#[test]
fn only_release_builds_are_enforced() {
    let v = vectors(); let d = tempfile::tempdir().unwrap();
    assert!(svc(d.path(), &v, "TK-1111-1111-1111-1111-1111", BuildKind::Release).status(1).enforced);
    assert!(!svc(d.path(), &v, "TK-1111-1111-1111-1111-1111", BuildKind::UnlicensedTest).status(1).enforced);
}

#[test]
fn removing_the_license_returns_to_not_activated() {
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let p = &v.extra.seq_pair;
    let s = svc(d.path(), &v, &p.device_code, BuildKind::Release);
    s.import_text(&text(&p.new), p.now).unwrap();
    assert!(s.remove());
    assert_eq!(s.status(p.now).check.state, LicenseState::NotActivated);
}

#[cfg(windows)]
#[test]
fn dpapi_round_trip_and_entropy_binding() {
    use trackit_license::vault::{DpapiProtector, Protector};
    let p = DpapiProtector;
    let sealed = p.protect(b"secret", b"device-A").unwrap();
    assert_ne!(sealed, b"secret");
    assert_eq!(p.unprotect(&sealed, b"device-A").unwrap(), b"secret");
    assert!(p.unprotect(&sealed, b"device-B").is_err());
}

#[cfg(windows)]
#[test]
fn windows_device_identity_is_native_and_stable() {
    let a = trackit_license::hw::collect(); let b = trackit_license::hw::collect();
    assert!(a.native); assert_eq!(a.code, b.code); assert!(a.parts.iter().any(|p| !p.is_empty()));
}

/// Real license through the real Windows DPAPI vault: store → "restart" (new service) → verify;
/// corrupted / truncated / deleted vault is treated as absent. Runs only on Windows CI.
#[cfg(windows)]
#[test]
fn dpapi_vault_full_lifecycle_with_real_license() {
    use trackit_license::vault::{default_protector, Vault};
    let v = vectors(); let d = tempfile::tempdir().unwrap(); let code = vec_code(&v, "v1 valid"); let now = v.extra.seq_pair.now;
    let mk = || {
        let vault = Vault::new(d.path().to_path_buf(), default_protector(), format!("trackit-client-vault:v1:{code}").into_bytes());
        LicenseService::new(vault, dev(&code), &v.public_key, BuildKind::Release)
    };
    let s = mk();
    assert_eq!(s.status(now).vault_kind, "windows-dpapi");
    assert!(s.import_text(&text(&doc_of(&v, "v1 valid")), now).unwrap().usable);
    let file = d.path().join("license.vault");
    let raw = std::fs::read(&file).unwrap();
    assert!(!String::from_utf8_lossy(&raw).contains("payload"), "vault must be encrypted");
    drop(s);
    assert!(mk().status(now + 1000).check.usable, "survives restart");
    let mut bad = raw.clone(); let n = bad.len() / 2; bad[n] ^= 0xFF; std::fs::write(&file, &bad).unwrap();
    assert_eq!(mk().status(now + 2000).check.state, LicenseState::NotActivated, "corrupted blob");
    std::fs::write(&file, &raw[..raw.len() / 2]).unwrap();
    assert_eq!(mk().status(now + 3000).check.state, LicenseState::NotActivated, "truncated blob");
    std::fs::write(&file, b"").unwrap();
    assert_eq!(mk().status(now + 4000).check.state, LicenseState::NotActivated, "empty file");
    std::fs::remove_file(&file).unwrap();
    assert_eq!(mk().status(now + 5000).check.state, LicenseState::NotActivated, "missing file");
}
