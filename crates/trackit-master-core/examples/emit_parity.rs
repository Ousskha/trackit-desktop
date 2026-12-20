//! Emits licenses/feeds signed by the RUST Master (throw-away test key, fast KDF) in the shared vector schema,
//! so the TypeScript client core can verify them: `node master/tests/vectors.mjs <file>`.
use trackit_license::vault::AesProtector;
use trackit_master_core::crypto::KDF_TEST;
use trackit_master_core::*;

fn main() {
    let out = std::env::args().nth(1).expect("usage: emit_parity <out.json>");
    let dir = std::env::temp_dir().join(format!("tk-parity-{}", std::process::id()));
    let now = 1_800_000_000_000i64;
    let mut m = Master::new(dir.clone(), Box::new(AesProtector), KDF_TEST).with_clock(move || now);
    let pubkey = m.generate("Parity-Test-Only-2026!").unwrap();
    let c = m.add_customer("Parity Shop", "", "", "").unwrap();
    let a = "TK-AAAA-BBBB-CCCC-DDDD-EEEE";
    let b = "TK-1111-2222-3333-4444-5555";
    let feats: Vec<String> = trackit_license::FEATURES.iter().map(|s| s.to_string()).collect();
    let req = |dev: &str, hw: Option<std::collections::BTreeMap<String, Vec<String>>>| IssueRequest { customer_id: c.id.clone(), duration: "annual".into(), devices: vec![dev.into()], max_devices: 2, features: feats.clone(), feed_url: String::new(), online_check_days: None, grace_days: 30, hw };
    let parts: Vec<String> = ["aa", "bb", "cc", "dd", "ee"].iter().map(|x| format!("{x:0<16}")).collect();
    let v1 = m.issue(req(a, None)).unwrap();
    let v2 = m.issue(req(a, Some([(a.to_string(), parts.clone())].into()))).unwrap();
    let sus = m.issue(req(a, None)).unwrap();
    let rev = m.issue(req(a, None)).unwrap();
    let xfer = m.issue(req(a, None)).unwrap();
    m.suspend(&sus.license.license.license_id).unwrap();
    m.revoke(&rev.license.license.license_id).unwrap();
    m.transfer(&xfer.license.license.license_id, a, b, None).unwrap();
    let feed = m.build_feed().unwrap();
    let mut moved = parts.clone();
    moved[0] = format!("{:0<16}", "nn");
    let case = |name: &str, doc: &trackit_license::SignedDoc, dev: &str, p: &[String], feed: Option<&trackit_license::SignedDoc>, state: &str| {
        serde_json::json!({ "name": name, "license": doc, "device_code": dev, "device_parts": p, "now": now, "feed": feed, "last_seen": 0, "last_online_ok": null, "expect_state": state, "expect_usable": state == "valid" })
    };
    let cases = vec![
        case("rust-master v1 license", &v1.doc, a, &[], None, "valid"),
        case("rust-master v1 other device", &v1.doc, b, &[], None, "wrong_device"),
        case("rust-master v2 exact code", &v2.doc, a, &parts, None, "valid"),
        case("rust-master v2 tolerant (guid+disk changed)", &v2.doc, b, &moved, None, "valid"),
        case("rust-master suspended via feed", &sus.doc, a, &[], Some(&feed), "suspended"),
        case("rust-master revoked via feed", &rev.doc, a, &[], Some(&feed), "revoked"),
        case("rust-master transfer via feed: new device ok", &xfer.doc, b, &[], Some(&feed), "valid"),
        case("rust-master transfer via feed: old device refused", &xfer.doc, a, &[], Some(&feed), "wrong_device"),
    ];
    std::fs::write(&out, serde_json::to_string_pretty(&serde_json::json!({ "public_key": pubkey, "cases": cases })).unwrap()).unwrap();
    let _ = std::fs::remove_dir_all(dir);
    println!("wrote {} cases", 8);
}
