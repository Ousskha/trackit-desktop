//! Cross-implementation vectors: signed by the Node Master engine, verified here by the Rust core.
use serde::Deserialize;
use trackit_license::core::{check_license, CheckInput, SignedDoc};

#[derive(Deserialize)]
struct Case {
    name: String,
    license: Option<SignedDoc>,
    device_code: String,
    device_parts: Vec<String>,
    now: i64,
    feed: Option<SignedDoc>,
    last_seen: i64,
    last_online_ok: Option<i64>,
    expect_state: String,
    expect_usable: bool,
}
#[derive(Deserialize)]
struct Vectors {
    public_key: String,
    cases: Vec<Case>,
}

#[test]
fn rust_core_agrees_with_signed_vectors() {
    let v: Vectors = serde_json::from_str(include_str!("vectors.json")).unwrap();
    assert!(v.cases.len() >= 20);
    let mut failures = vec![];
    for c in &v.cases {
        let r = check_license(&CheckInput {
            license: c.license.as_ref(),
            public_key_hex: &v.public_key,
            device_code: &c.device_code,
            device_parts: &c.device_parts,
            now: c.now,
            feed: c.feed.as_ref(),
            last_seen: c.last_seen,
            last_online_ok: c.last_online_ok,
        });
        if r.state.as_str() != c.expect_state || r.usable != c.expect_usable {
            failures.push(format!("{}: got {} want {}", c.name, r.state.as_str(), c.expect_state));
        }
    }
    assert!(failures.is_empty(), "vector mismatches: {failures:#?}");
}

#[test]
fn wrong_public_key_rejects_every_license() {
    let v: Vectors = serde_json::from_str(include_str!("vectors.json")).unwrap();
    let other = "0".repeat(63) + "1";
    let c = v.cases.iter().find(|c| c.name == "v1 valid").unwrap();
    let r = check_license(&CheckInput {
        license: c.license.as_ref(),
        public_key_hex: &other,
        device_code: &c.device_code,
        device_parts: &[],
        now: c.now,
        feed: None,
        last_seen: 0,
        last_online_ok: None,
    });
    assert!(!r.usable);
}

#[test]
fn missing_or_malformed_public_key_never_validates() {
    let v: Vectors = serde_json::from_str(include_str!("vectors.json")).unwrap();
    let c = v.cases.iter().find(|c| c.name == "v1 valid").unwrap();
    for pk in ["", "zz", "abcd"] {
        let r = check_license(&CheckInput { license: c.license.as_ref(), public_key_hex: pk, device_code: &c.device_code, device_parts: &[], now: c.now, feed: None, last_seen: 0, last_online_ok: None });
        assert!(!r.usable, "pk {pk:?} must not validate");
    }
}
