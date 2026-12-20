//! Build-kind gate. The decision whether a build enforces licensing is made HERE, at compile time,
//! and baked into the binary — there is no runtime/JS/env switch that can turn enforcement off.
//!
//!  * TRACKIT_BUILD_KIND=release          → commercial customer build. REQUIRES TRACKIT_PUBKEY
//!                                          (64-hex Ed25519 PUBLIC key); the build FAILS without it.
//!  * TRACKIT_BUILD_KIND=unlicensed-test  → clearly marked test build; gate is open; never ship it.
//!  * unset                               → release profile ⇒ `release`; debug profile ⇒ `unlicensed-test`.

fn is_valid_pubkey(k: &str) -> bool {
    k.len() == 64 && k.chars().all(|c| c.is_ascii_hexdigit()) && !k.chars().all(|c| c == '0')
}

fn main() {
    for v in ["TRACKIT_BUILD_KIND", "TRACKIT_PUBKEY", "VITE_TRACKIT_PUBKEY", "PROFILE"] {
        println!("cargo:rerun-if-env-changed={v}");
    }
    let profile = std::env::var("PROFILE").unwrap_or_default();
    let kind = std::env::var("TRACKIT_BUILD_KIND")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| if profile == "release" { "release".into() } else { "unlicensed-test".into() });
    let key = std::env::var("TRACKIT_PUBKEY")
        .ok()
        .filter(|s| !s.is_empty())
        .or_else(|| std::env::var("VITE_TRACKIT_PUBKEY").ok().filter(|s| !s.is_empty()))
        .unwrap_or_default();

    match kind.as_str() {
        "release" => {
            if !is_valid_pubkey(&key) {
                panic!(
                    "\n\nREFUSING TO BUILD A RELEASE (customer) APP: TRACKIT_PUBKEY is missing or not a 64-hex Ed25519 public key.\n\
                     Set TRACKIT_PUBKEY to your Trackit Master PUBLIC key, or build a marked test build with TRACKIT_BUILD_KIND=unlicensed-test.\n"
                );
            }
        }
        "unlicensed-test" => {
            if !key.is_empty() && !is_valid_pubkey(&key) {
                panic!("TRACKIT_PUBKEY is set but is not a valid 64-hex public key");
            }
        }
        other => panic!("unknown TRACKIT_BUILD_KIND '{other}' (use 'release' or 'unlicensed-test')"),
    }
    println!("cargo:rustc-env=TRACKIT_BUILD_KIND_BAKED={kind}");
    println!("cargo:rustc-env=TRACKIT_PUBKEY_BAKED={key}");
    tauri_build::build()
}
