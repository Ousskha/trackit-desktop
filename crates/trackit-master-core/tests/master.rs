//! Master operations, signing, backup/restore, permissions. Uses the portable AES protector (Windows DPAPI is exercised by the Windows CI job).
use std::sync::{atomic::{AtomicI64, Ordering}, Arc};
use trackit_license::core::{check_license, CheckInput, SignedDoc};
use trackit_license::vault::{AesProtector, Protector};
use trackit_license::LicenseState;
use trackit_master_core::crypto::KDF_TEST;
use trackit_master_core::*;

const DAY: i64 = 86_400_000;
const T0: i64 = 1_800_000_000_000;
const PW: &str = "Owner-Pass-2026!x";
const BPW: &str = "Backup-Pass-2026!y";
const DEV_A: &str = "TK-AAAA-BBBB-CCCC-DDDD-EEEE";
const DEV_B: &str = "TK-1111-2222-3333-4444-5555";

fn mk(dir: &std::path::Path) -> (Master, Arc<AtomicI64>) {
    let clock = Arc::new(AtomicI64::new(T0));
    let c = clock.clone();
    (Master::new(dir.to_path_buf(), Box::new(AesProtector), KDF_TEST).with_clock(move || c.load(Ordering::SeqCst)), clock)
}
fn issue_req(cust: &str, dev: &str) -> IssueRequest {
    IssueRequest { customer_id: cust.into(), duration: "annual".into(), devices: vec![dev.into()], max_devices: 2, features: trackit_license::FEATURES.iter().map(|s| s.to_string()).collect(), feed_url: String::new(), online_check_days: None, grace_days: 30, hw: None }
}
fn ready() -> (tempfile::TempDir, Master, Arc<AtomicI64>, String, Customer) {
    let d = tempfile::tempdir().unwrap();
    let (mut m, clk) = mk(d.path());
    let pubkey = m.generate(PW).unwrap();
    let c = m.add_customer("Boutique Atlas", "0600", "a@b.ma", "").unwrap();
    (d, m, clk, pubkey, c)
}
fn check(doc: &SignedDoc, pubkey: &str, dev: &str, parts: &[String], now: i64, feed: Option<&SignedDoc>) -> LicenseState {
    check_license(&CheckInput { license: Some(doc), public_key_hex: pubkey, device_code: dev, device_parts: parts, now, feed, last_seen: 0, last_online_ok: None }).state
}

#[test]
fn first_run_generates_key_and_enforces_password_policy() {
    let d = tempfile::tempdir().unwrap();
    let (mut m, _) = mk(d.path());
    assert!(!m.initialized());
    for weak in ["short", "alllowercaseletters", "aaaaaaaaaaaaaaaa", "12345678901234"] {
        assert_eq!(m.generate(weak).unwrap_err().code, "weak_password", "{weak}");
    }
    assert!(!m.initialized(), "a rejected password must not create a key");
    let pubkey = m.generate(PW).unwrap();
    assert_eq!(pubkey.len(), 64);
    assert!(m.initialized() && m.state().unlocked);
    assert_eq!(m.generate(PW).unwrap_err().code, "already_initialized", "never replace an existing key");
}

#[test]
fn nothing_on_disk_is_plaintext_key_or_customer_data() {
    let (d, mut m, _, pubkey, _) = ready();
    let bk = m.export_backup(PW, BPW).unwrap();
    for e in std::fs::read_dir(d.path()).unwrap() {
        let path = e.unwrap().path();
        let raw = std::fs::read(&path).unwrap();
        let s = String::from_utf8_lossy(&raw);
        assert!(!s.contains("Boutique") && !s.contains("a@b.ma"), "customer data in a non-vault file");
        // any 64-hex token on disk must be the PUBLIC key (audit.log legitimately holds 64-hex HMACs)
        if path.file_name().unwrap() == "audit.log" { continue; }
        for tok in s.split(|c: char| !c.is_ascii_hexdigit()).filter(|t| t.len() == 64) {
            assert_eq!(tok, pubkey, "unexpected 64-hex secret-looking token");
        }
    }
    let s = String::from_utf8_lossy(&bk);
    assert!(!s.contains("Boutique") && !s.contains("seed"), "backup must be opaque");
}

#[test]
fn lock_unlock_wrong_password_and_lockout() {
    let (d, mut m, clk, _, _) = ready();
    m.lock();
    assert!(!m.state().unlocked);
    for _ in 0..4 {
        assert_eq!(m.unlock("wrong-password-123!A").unwrap_err().code, "wrong_password");
    }
    assert_eq!(m.unlock("wrong-password-123!A").unwrap_err().code, "wrong_password");
    assert_eq!(m.unlock(PW).unwrap_err().code, "locked_out", "5 failures lock authentication even for the right password");
    assert!(m.state().locked_out_until.is_some());
    clk.fetch_add(10_000, Ordering::SeqCst);
    m.unlock(PW).unwrap();
    assert!(m.state().unlocked);
    // failures before the successful unlock are recorded in the audit log
    assert!(m.audit_list(50).unwrap().iter().any(|e| e.action == "auth.failed_attempts_before_unlock"));
    // a fresh process (new Master on same dir) still sees the key and needs the password
    let (mut m2, _) = mk(d.path());
    assert!(m2.initialized() && !m2.state().unlocked);
}

#[test]
fn every_operation_is_refused_while_locked() {
    let (_d, mut m, _, _, c) = ready();
    m.lock();
    let l = |e: Res<_>| -> &'static str { match e { Err(e) => e.code, Ok(_) => "OK!" } };
    assert_eq!(l(m.customers().map(|_| ())), "locked");
    assert_eq!(l(m.add_customer("x", "", "", "").map(|_| ())), "locked");
    assert_eq!(l(m.issue(issue_req(&c.id, DEV_A)).map(|_| ())), "locked");
    assert_eq!(l(m.licenses(None, None).map(|_| ())), "locked");
    assert_eq!(l(m.dashboard().map(|_| ())), "locked");
    assert_eq!(l(m.build_feed().map(|_| ())), "locked");
    assert_eq!(l(m.export_feed().map(|_| ())), "locked");
    assert_eq!(l(m.audit_list(5).map(|_| ())), "locked");
    assert_eq!(l(m.audit_verify().map(|_| ())), "locked");
    assert_eq!(l(m.export_backup(PW, BPW).map(|_| ())), "locked");
    assert_eq!(l(m.settings().map(|_| ())), "locked");
    assert_eq!(l(m.change_password(PW, "Another-Pass-2026!z")), "locked");
    assert_eq!(l(m.revoke("L-X").map(|_| ())), "locked");
}

#[test]
fn auto_lock_after_inactivity() {
    let (_d, mut m, clk, _, _) = ready();
    m.set_settings("", 5).unwrap();
    clk.fetch_add(4 * 60_000, Ordering::SeqCst);
    assert!(m.customers().is_ok(), "activity resets the timer");
    clk.fetch_add(4 * 60_000, Ordering::SeqCst);
    assert!(m.customers().is_ok());
    clk.fetch_add(6 * 60_000, Ordering::SeqCst);
    assert_eq!(m.customers().unwrap_err().code, "locked");
}

#[test]
fn signed_license_verifies_in_the_client_core_and_tampering_fails() {
    let (_d, mut m, _, pubkey, c) = ready();
    let out = m.issue(issue_req(&c.id, DEV_A)).unwrap();
    assert_eq!(check(&out.doc, &pubkey, DEV_A, &[], T0, None), LicenseState::Valid);
    assert_eq!(check(&out.doc, &pubkey, DEV_B, &[], T0, None), LicenseState::WrongDevice);
    assert_eq!(check(&out.doc, &"00".repeat(32), DEV_A, &[], T0, None), LicenseState::BadSignature, "another key must not validate");
    let mut forged = out.doc.clone();
    forged.payload = forged.payload.replace("Boutique Atlas", "Boutique Hacked");
    assert_eq!(check(&forged, &pubkey, DEV_A, &[], T0, None), LicenseState::BadSignature);
    assert_eq!(check(&out.doc, &pubkey, DEV_A, &[], T0 + 366 * DAY, None), LicenseState::Expired);
    // compact form round-trips through the client parser
    let parsed = trackit_license::parse_license_text(&out.compact).unwrap();
    assert_eq!(check(&parsed, &pubkey, DEV_A, &[], T0, None), LicenseState::Valid);
    // v1 format (no hw): payload carries v:1
    let p: serde_json::Value = serde_json::from_str(&out.doc.payload).unwrap();
    assert_eq!(p["v"], 1);
    assert!(p.get("hw").is_none());
}

#[test]
fn hardware_bound_license_uses_v2_and_survives_a_disk_swap_but_not_a_clone() {
    let (_d, mut m, _, pubkey, c) = ready();
    let parts: Vec<String> = ["aa", "bb", "cc", "dd", "ee"].iter().map(|x| format!("{x:0<16}")).collect();
    let mut r = issue_req(&c.id, DEV_A);
    r.hw = Some([(DEV_A.to_string(), parts.clone())].into());
    let out = m.issue(r).unwrap();
    assert_eq!(serde_json::from_str::<serde_json::Value>(&out.doc.payload).unwrap()["v"], 2);
    let mut moved = parts.clone();
    moved[0] = format!("{:0<16}", "nn"); // new MachineGuid
    moved[4] = format!("{:0<16}", "mm"); // new disk
    assert_eq!(check(&out.doc, &pubkey, DEV_B, &moved, T0, None), LicenseState::Valid);
    let mut clone = parts.clone();
    clone[1] = "x".repeat(16); clone[2] = "y".repeat(16);
    assert_eq!(check(&out.doc, &pubkey, DEV_B, &clone, T0, None), LicenseState::WrongDevice);
}

#[test]
fn lifecycle_renew_suspend_resume_revoke_transfer_via_signed_feed() {
    let (_d, mut m, clk, pubkey, c) = ready();
    let out = m.issue(issue_req(&c.id, DEV_A)).unwrap();
    let id = out.license.license.license_id.clone();
    let first_exp = out.license.license.expires_at.unwrap();
    // renew extends from the current expiry (not from "now")
    clk.fetch_add(10 * DAY, Ordering::SeqCst);
    m.unlock(PW).unwrap(); // the 10-day jump exceeded the idle auto-lock
    let r = m.renew(&id, "annual").unwrap();
    assert_eq!(r.license.license.expires_at.unwrap(), first_exp + 365 * DAY);
    assert_eq!(r.license.license.seq, 2);
    // suspend → feed says suspended → client blocks; resume → ok
    m.suspend(&id).unwrap();
    let now = T0 + 11 * DAY;
    let feed = m.build_feed().unwrap();
    assert_eq!(check(&r.doc, &pubkey, DEV_A, &[], now, Some(&feed)), LicenseState::Suspended);
    m.resume(&id).unwrap();
    let feed = m.build_feed().unwrap();
    assert_eq!(check(&r.doc, &pubkey, DEV_A, &[], now, Some(&feed)), LicenseState::Valid);
    // transfer to another PC: the feed authorises the new device and drops the old one
    let t = m.transfer(&id, DEV_A, DEV_B, None).unwrap();
    assert_eq!(t.license.license.devices, vec![DEV_B.to_string()]);
    let feed = m.build_feed().unwrap();
    assert_eq!(check(&r.doc, &pubkey, DEV_B, &[], now, Some(&feed)), LicenseState::Valid, "old doc + new feed authorises the new PC");
    assert_eq!(check(&r.doc, &pubkey, DEV_A, &[], now, Some(&feed)), LicenseState::WrongDevice);
    assert_eq!(check(&t.doc, &pubkey, DEV_B, &[], now, None), LicenseState::Valid, "re-issued document also works offline");
    // revoke is final
    m.revoke(&id).unwrap();
    let feed = m.build_feed().unwrap();
    assert_eq!(check(&t.doc, &pubkey, DEV_B, &[], now, Some(&feed)), LicenseState::Revoked);
    assert_eq!(m.renew(&id, "annual").unwrap_err().code, "revoked");
    assert_eq!(m.resume(&id).unwrap_err().code, "revoked");
    assert_eq!(m.transfer(&id, DEV_B, DEV_A, None).unwrap_err().code, "revoked");
    // history keeps every step
    let h: Vec<_> = m.licenses(None, None).unwrap()[0].license.history.iter().map(|h| h.action.clone()).collect();
    assert_eq!(h, ["issue", "renew", "suspend", "resume", "transfer", "revoke"]);
}

#[test]
fn validation_of_devices_features_limits_and_durations() {
    let (_d, mut m, _, _, c) = ready();
    let mut e = |r: IssueRequest| m.issue(r).unwrap_err().code;
    let mut r = issue_req(&c.id, "TK-NOPE"); assert_eq!(e(r.clone()), "bad_device");
    r = issue_req(&c.id, DEV_A); r.devices = vec![]; assert_eq!(e(r), "device_required");
    r = issue_req(&c.id, DEV_A); r.max_devices = 0; assert_eq!(e(r), "device_limit");
    r = issue_req(&c.id, DEV_A); r.devices = vec![DEV_A.into(), DEV_B.into()]; r.max_devices = 1; assert_eq!(e(r), "device_limit");
    r = issue_req(&c.id, DEV_A); r.devices = vec![DEV_A.into(), DEV_A.into()]; assert_eq!(e(r), "bad_device");
    r = issue_req(&c.id, DEV_A); r.features = vec!["sales".into(), "nuclear".into()]; assert_eq!(e(r), "bad_features");
    r = issue_req(&c.id, DEV_A); r.features = vec![]; assert_eq!(e(r), "bad_features");
    r = issue_req(&c.id, DEV_A); r.duration = "forever".into(); assert_eq!(e(r), "bad_duration");
    r = issue_req(&c.id, DEV_A); r.duration = "until:1000".into(); assert_eq!(e(r), "bad_duration");
    r = issue_req(&c.id, DEV_A); r.feed_url = "http://insecure.example/feed.json".into(); assert_eq!(e(r), "bad_feed_url");
    r = issue_req("C-NONE", DEV_A); assert_eq!(e(r), "unknown_customer");
    // permanent + explicit date + custom days all work
    let mut p = issue_req(&c.id, DEV_A); p.duration = "permanent".into();
    assert_eq!(m.issue(p).unwrap().license.license.expires_at, None);
    let mut u = issue_req(&c.id, DEV_B); u.duration = format!("until:{}", T0 + 5 * DAY);
    assert_eq!(m.issue(u).unwrap().license.license.expires_at, Some(T0 + 5 * DAY));
    let mut dd = issue_req(&c.id, DEV_A); dd.duration = "days:45".into();
    assert_eq!(m.issue(dd).unwrap().license.license.expires_at, Some(T0 + 45 * DAY));
}

#[test]
fn features_device_limits_add_remove_device() {
    let (_d, mut m, _, pubkey, c) = ready();
    let out = m.issue(issue_req(&c.id, DEV_A)).unwrap();
    let id = out.license.license.license_id;
    let f = m.set_features(&id, vec!["sales".into(), "stock".into()]).unwrap();
    assert_eq!(f.license.license.features, ["sales", "stock"]);
    assert_eq!(m.set_features(&id, vec!["x".into()]).unwrap_err().code, "bad_features");
    let a = m.add_device(&id, DEV_B, None).unwrap();
    assert_eq!(check(&a.doc, &pubkey, DEV_B, &[], T0, None), LicenseState::Valid);
    assert_eq!(m.add_device(&id, "TK-9999-9999-9999-9999-9999", None).unwrap_err().code, "device_limit");
    assert_eq!(m.set_max_devices(&id, 1).unwrap_err().code, "device_limit");
    m.set_max_devices(&id, 3).unwrap();
    let r = m.remove_device(&id, DEV_B).unwrap();
    assert_eq!(r.license.license.devices, vec![DEV_A.to_string()]);
    assert_eq!(m.remove_device(&id, DEV_A).unwrap_err().code, "device_required");
}

#[test]
fn customers_crud_and_protection() {
    let (_d, mut m, _, _, c) = ready();
    assert_eq!(m.add_customer("  ", "", "", "").unwrap_err().code, "name_required");
    let u = m.update_customer(&c.id, "Atlas SARL", "0611", "x@y.ma", "vip").unwrap();
    assert_eq!(u.name, "Atlas SARL");
    let out = m.issue(issue_req(&c.id, DEV_A)).unwrap();
    assert_eq!(m.delete_customer(&c.id).unwrap_err().code, "customer_has_licenses");
    // customer rename flows into the next signed document
    let r = m.suspend(&out.license.license.license_id).unwrap();
    assert!(r.doc.payload.contains("Atlas SARL"));
    let other = m.add_customer("Temp", "", "", "").unwrap();
    m.delete_customer(&other.id).unwrap();
    assert_eq!(m.customers().unwrap().len(), 1);
}

#[test]
fn audit_chain_detects_tampering_and_survives_password_change() {
    let (d, mut m, _, _, c) = ready();
    m.issue(issue_req(&c.id, DEV_A)).unwrap();
    let v = m.audit_verify().unwrap();
    assert!(v.ok && v.entries >= 3);
    m.change_password(PW, "New-Owner-Pass-2027#q").unwrap();
    assert!(m.audit_verify().unwrap().ok);
    m.lock();
    assert_eq!(m.unlock(PW).unwrap_err().code, "wrong_password");
    m.unlock("New-Owner-Pass-2027#q").unwrap();
    assert!(m.audit_verify().unwrap().ok, "audit key derives from the key, not the password");
    // tamper: edit an entry / delete a line
    let p = d.path().join("audit.log");
    let orig = std::fs::read_to_string(&p).unwrap();
    std::fs::write(&p, orig.replacen("customer.add", "customer.adx", 1)).unwrap();
    assert!(!m.audit_verify().unwrap().ok);
    let lines: Vec<_> = orig.lines().collect();
    std::fs::write(&p, [lines[0], lines[2], lines[3]].join("\n") + "\n").unwrap();
    let v = m.audit_verify().unwrap();
    assert!(!v.ok && v.bad_at == Some(1));
    std::fs::write(&p, orig).unwrap();
    assert!(m.audit_verify().unwrap().ok);
}

#[test]
fn password_change_requires_old_password_and_policy() {
    let (_d, mut m, _, _, _) = ready();
    assert_eq!(m.change_password("wrong-wrong-12!A", "New-Owner-Pass-2027#q").unwrap_err().code, "wrong_password");
    assert_eq!(m.change_password(PW, "weak").unwrap_err().code, "weak_password");
    assert_eq!(m.change_password(PW, PW).unwrap_err().code, "weak_password");
}

#[test]
fn backup_and_restore_on_another_installation() {
    let (_d, mut m, _, pubkey, c) = ready();
    let out = m.issue(issue_req(&c.id, DEV_A)).unwrap();
    // policy
    assert_eq!(m.export_backup("wrong-wrong-12!A", BPW).unwrap_err().code, "wrong_password");
    assert_eq!(m.export_backup(PW, PW).unwrap_err().code, "same_password");
    assert_eq!(m.export_backup(PW, "weak").unwrap_err().code, "weak_password");
    let bytes = m.export_backup(PW, BPW).unwrap();
    assert!(m.settings().unwrap().last_backup_at.is_some());
    // restore test while the original is alive
    let info = m.verify_backup(&bytes, BPW).unwrap();
    assert_eq!((info.public_key.as_str(), info.customers, info.licenses, info.matches_current_key), (pubkey.as_str(), 1, 1, Some(true)));
    assert_eq!(m.verify_backup(&bytes, "Wrong-Backup-1234!").unwrap_err().code, "wrong_password");
    // "new Windows installation": empty data dir
    let d2 = tempfile::tempdir().unwrap();
    let (mut n, _) = mk(d2.path());
    assert_eq!(n.restore_backup(&bytes, "Wrong-Backup-1234!", "Fresh-Owner-Pass-1!x").unwrap_err().code, "wrong_password");
    assert!(!n.initialized(), "failed restore leaves nothing behind");
    let mut corrupt = bytes.clone();
    let k = corrupt.len() / 2; corrupt[k] ^= 1;
    assert!(n.restore_backup(&corrupt, BPW, "Fresh-Owner-Pass-1!x").is_err());
    assert!(!n.initialized());
    assert_eq!(n.restore_backup(&bytes, BPW, "weak").unwrap_err().code, "weak_password");
    assert_eq!(n.restore_backup(&bytes, BPW, "Fresh-Owner-Pass-1!x").unwrap(), pubkey);
    // same key, same data, owner password is the NEW one
    assert_eq!(n.licenses(None, None).unwrap().len(), 1);
    assert_eq!(n.customers().unwrap()[0].name, "Boutique Atlas");
    assert!(n.audit_verify().unwrap().ok, "audit chain restored and verifies");
    // the restored installation signs licenses the same client public key accepts, and old licenses stay valid
    let c2 = n.add_customer("Nouveau", "", "", "").unwrap();
    let fresh = n.issue(issue_req(&c2.id, DEV_B)).unwrap();
    assert_eq!(check(&fresh.doc, &pubkey, DEV_B, &[], T0, None), LicenseState::Valid);
    assert_eq!(check(&out.doc, &pubkey, DEV_A, &[], T0, None), LicenseState::Valid);
    let re = n.licenses(None, None).unwrap().into_iter().find(|l| l.license.license_id == out.license.license.license_id).unwrap();
    assert_eq!(re.license.seq, 1);
    n.lock();
    assert_eq!(n.unlock(PW).unwrap_err().code, "wrong_password");
    n.unlock("Fresh-Owner-Pass-1!x").unwrap();
    // restore never overwrites an existing key
    assert_eq!(n.restore_backup(&bytes, BPW, "Fresh-Owner-Pass-1!x").unwrap_err().code, "already_initialized");
    assert_eq!(m.restore_backup(&bytes, BPW, "Fresh-Owner-Pass-1!x").unwrap_err().code, "already_initialized");
}

#[test]
fn backup_of_a_different_key_is_reported_by_verify() {
    let (_d, mut m, _, _, _) = ready();
    let d2 = tempfile::tempdir().unwrap();
    let (mut other, _) = mk(d2.path());
    other.generate("Other-Owner-Pass-1!x").unwrap();
    let ob = other.export_backup("Other-Owner-Pass-1!x", BPW).unwrap();
    assert_eq!(m.verify_backup(&ob, BPW).unwrap().matches_current_key, Some(false));
}

struct Broken;
impl Protector for Broken {
    fn protect(&self, p: &[u8], _: &[u8]) -> std::io::Result<Vec<u8>> { Ok(p.to_vec()) }
    fn unprotect(&self, _: &[u8], _: &[u8]) -> std::io::Result<Vec<u8>> { Err(std::io::Error::new(std::io::ErrorKind::Other, "dpapi")) }
    fn kind(&self) -> &'static str { "broken" }
}
#[test]
fn undecryptable_store_reports_storage_unreadable_and_never_regenerates() {
    let (d, mut m, _, _, _) = ready();
    m.lock();
    let mut moved = Master::new(d.path().to_path_buf(), Box::new(Broken), KDF_TEST);
    assert!(moved.initialized());
    assert_eq!(moved.unlock(PW).unwrap_err().code, "storage_unreadable");
    assert_eq!(moved.generate(PW).unwrap_err().code, "already_initialized", "a key we cannot read is never silently replaced");
}

#[test]
fn dashboard_counts_and_devices_view() {
    let (_d, mut m, clk, _, c) = ready();
    let a = m.issue(issue_req(&c.id, DEV_A)).unwrap().license.license.license_id;
    let mut soon = issue_req(&c.id, DEV_B); soon.duration = "days:10".into();
    m.issue(soon).unwrap();
    let mut perm = issue_req(&c.id, "TK-9999-8888-7777-6666-5555"); perm.duration = "permanent".into();
    let p = m.issue(perm).unwrap().license.license.license_id;
    m.suspend(&a).unwrap();
    m.revoke(&p).unwrap();
    let d = m.dashboard().unwrap();
    assert_eq!((d.customers, d.licenses, d.suspended, d.revoked, d.expiring, d.active, d.expired), (1, 3, 1, 1, 1, 0, 0));
    assert_eq!(d.devices, 2, "revoked licenses do not count");
    assert_eq!(d.expiring_soon.len(), 1);
    clk.fetch_add(20 * DAY, Ordering::SeqCst);
    m.unlock(PW).unwrap();
    assert_eq!(m.dashboard().unwrap().expired, 1);
    let rows = m.devices().unwrap();
    assert_eq!(rows.len(), 3);
    assert!(rows.iter().any(|r| r.code == DEV_A && r.effective == "suspended" && r.last_event == "suspend"));
    assert_eq!(m.licenses(Some("revoked"), None).unwrap().len(), 1);
    assert_eq!(m.licenses(None, Some("atlas")).unwrap().len(), 3);
    assert_eq!(m.licenses(None, Some("zzz")).unwrap().len(), 0);
}

#[test]
fn feed_export_is_signed_listed_and_audited() {
    let (_d, mut m, _, pubkey, c) = ready();
    let id = m.issue(issue_req(&c.id, DEV_A)).unwrap().license.license.license_id;
    let doc = m.export_feed().unwrap();
    let v = trackit_license::verify_signed(&doc, &pubkey).unwrap();
    assert_eq!(v["product"], "trackit");
    assert_eq!(v["entries"][&id]["status"], "active");
    assert!(m.settings().unwrap().last_feed_export_at.is_some());
    assert!(m.audit_list(5).unwrap().iter().any(|e| e.action == "feed.export"));
}

#[test]
fn request_code_parsing() {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B, Engine};
    let parts = ["a".repeat(16), "".into(), "b".repeat(16), "c".repeat(16), "d".repeat(16)];
    let ok = format!("TKR1.{}", B.encode(serde_json::json!({ "v": 1, "code": DEV_A, "parts": parts }).to_string()));
    let r = parse_request_code(&ok).unwrap();
    assert_eq!((r.code.as_str(), r.parts.len()), (DEV_A, 5));
    for bad in ["TK-AAAA", "TKR1.@@@", &format!("TKR1.{}", B.encode(r#"{"code":"TK-X","parts":[]}"#))] {
        assert_eq!(parse_request_code(bad).unwrap_err().code, "bad_request_code");
    }
}

#[test]
fn settings_validation() {
    let (_d, mut m, _, _, _) = ready();
    assert_eq!(m.set_settings("http://x", 10).unwrap_err().code, "bad_feed_url");
    assert_eq!(m.set_settings("", 0).unwrap_err().code, "bad_period");
    let s = m.set_settings("https://example.github.io/trackit/feed.json", 15).unwrap();
    assert_eq!((s.auto_lock_minutes, s.default_feed_url.as_str()), (15, "https://example.github.io/trackit/feed.json"));
}
