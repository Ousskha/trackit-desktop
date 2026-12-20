//! Pure license logic. Port of `src/lib/license/core.ts` — both are checked against the same
//! signed test vectors (`tests/vectors.json`), so the two implementations cannot drift apart.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

pub const FEATURES: [&str; 12] = [
    "sales", "purchases", "stock", "catalog", "customers", "suppliers", "debts", "expenses", "profits", "reports",
    "users", "backup",
];
const DAY: i64 = 86_400_000;
pub const CLOCK_TOLERANCE_MS: i64 = 10 * 60_000;
/// Number of hardware components that must match for a v2 tolerant device match.
/// Slots (indexes into `hw`) rooted in physical hardware: smbios_uuid, board.
pub const HW_ANCHOR_SLOTS: [usize; 2] = [1, 2];
pub const HW_MATCH_THRESHOLD: usize = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedDoc {
    pub trackit: u8,
    pub payload: String,
    pub sig: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LicensePayload {
    pub v: u8,
    pub product: String,
    pub license_id: String,
    #[serde(default)]
    pub customer_id: String,
    pub customer_name: String,
    pub issued_at: i64,
    pub expires_at: Option<i64>,
    pub devices: Vec<String>,
    pub max_devices: u32,
    pub features: Vec<String>,
    pub seq: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feed_url: Option<String>,
    #[serde(default)]
    pub online_check_days: Option<i64>,
    #[serde(default)]
    pub grace_days: i64,
    /// v2 only: per authorised device code, the hardware component hashes it was issued for.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hw: Option<BTreeMap<String, Vec<String>>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseState {
    Valid,
    Expiring,
    Expired,
    BadSignature,
    Malformed,
    WrongDevice,
    Revoked,
    Suspended,
    ClockRollback,
    OnlineRequired,
    NotActivated,
}

impl LicenseState {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Valid => "valid",
            Self::Expiring => "expiring",
            Self::Expired => "expired",
            Self::BadSignature => "bad_signature",
            Self::Malformed => "malformed",
            Self::WrongDevice => "wrong_device",
            Self::Revoked => "revoked",
            Self::Suspended => "suspended",
            Self::ClockRollback => "clock_rollback",
            Self::OnlineRequired => "online_required",
            Self::NotActivated => "not_activated",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenseCheck {
    pub state: LicenseState,
    pub usable: bool,
    pub payload: Option<LicensePayload>,
    pub effective_expires_at: Option<i64>,
    pub days_left: Option<i64>,
    pub features: Vec<String>,
}

impl LicenseCheck {
    fn none(state: LicenseState) -> Self {
        Self { state, usable: false, payload: None, effective_expires_at: None, days_left: None, features: vec![] }
    }
}

pub struct CheckInput<'a> {
    pub license: Option<&'a SignedDoc>,
    pub public_key_hex: &'a str,
    pub device_code: &'a str,
    /// This machine's hardware component hashes (slot-ordered, "" = unavailable).
    pub device_parts: &'a [String],
    pub now: i64,
    pub feed: Option<&'a SignedDoc>,
    pub last_seen: i64,
    pub last_online_ok: Option<i64>,
}

pub fn normalize_device_code(c: &str) -> String {
    c.split_whitespace().collect::<String>().to_uppercase()
}

#[derive(Debug, PartialEq, Eq)]
pub enum VerifyError {
    Malformed,
    BadSignature,
}

/// Verifies `doc.sig` over the exact UTF-8 bytes of `doc.payload` and returns the parsed payload.
pub fn verify_signed(doc: &SignedDoc, public_key_hex: &str) -> Result<Value, VerifyError> {
    if doc.trackit != 1 {
        return Err(VerifyError::Malformed);
    }
    let pk_bytes: [u8; 32] = hex::decode(public_key_hex)
        .ok()
        .and_then(|b| b.try_into().ok())
        .ok_or(VerifyError::BadSignature)?;
    let pk = VerifyingKey::from_bytes(&pk_bytes).map_err(|_| VerifyError::BadSignature)?;
    let sig_bytes: [u8; 64] = URL_SAFE_NO_PAD
        .decode(doc.sig.as_bytes())
        .ok()
        .and_then(|b| b.try_into().ok())
        .ok_or(VerifyError::BadSignature)?;
    let sig = Signature::from_bytes(&sig_bytes);
    pk.verify(doc.payload.as_bytes(), &sig).map_err(|_| VerifyError::BadSignature)?;
    serde_json::from_str(&doc.payload).map_err(|_| VerifyError::BadSignature)
}

/// Accepts the JSON file text or the compact `TRACKIT-LIC-1.<base64url(json)>` form.
pub fn parse_license_text(text: &str) -> Option<SignedDoc> {
    let t = text.trim();
    let json: String = if let Some(rest) = t.strip_prefix("TRACKIT-LIC-1.") {
        String::from_utf8(URL_SAFE_NO_PAD.decode(rest.as_bytes()).ok()?).ok()?
    } else {
        t.to_string()
    };
    let d: SignedDoc = serde_json::from_str(&json).ok()?;
    if d.trackit == 1 {
        Some(d)
    } else {
        None
    }
}

fn valid_payload(p: &LicensePayload) -> bool {
    (p.v == 1 || p.v == 2) && p.product == "trackit" && !p.license_id.is_empty()
}

/// Does this machine match one of the licensed devices? Exact device code (v1/v2), or — for v2 —
/// at least `HW_MATCH_THRESHOLD` equal hardware component hashes against a licensed device's record.
fn device_authorised(p: &LicensePayload, devices: &[String], code: &str, parts: &[String]) -> bool {
    let code = normalize_device_code(code);
    if devices.iter().any(|d| normalize_device_code(d) == code) {
        return true;
    }
    if p.v < 2 {
        return false;
    }
    let Some(hw) = &p.hw else { return false };
    for d in devices {
        let key = normalize_device_code(d);
        let rec = hw.iter().find(|(k, _)| normalize_device_code(k) == key).map(|(_, v)| v);
        if let Some(rec) = rec {
            let eq = |i: usize| matches!((rec.get(i), parts.get(i)), (Some(a), Some(b)) if !a.is_empty() && !b.is_empty() && a == b);
            let n = (0..rec.len().min(parts.len())).filter(|i| eq(*i)).count();
            // Hardware anchors (SMBIOS UUID = slot 1, baseboard = slot 2) are the only identifiers that
            // do NOT travel with a disk image. If the license recorded any, at least one must still match,
            // otherwise an OS image cloned onto another PC (same MachineGuid + disk serial + CPU model) would pass.
            let anchored = HW_ANCHOR_SLOTS.iter().any(|i| rec.get(*i).map_or(false, |x| !x.is_empty()));
            let anchor_ok = !anchored || HW_ANCHOR_SLOTS.iter().any(|i| eq(*i));
            if n >= HW_MATCH_THRESHOLD && anchor_ok {
                return true;
            }
        }
    }
    false
}

pub fn check_license(i: &CheckInput) -> LicenseCheck {
    let Some(lic) = i.license else { return LicenseCheck::none(LicenseState::NotActivated) };
    let v = match verify_signed(lic, i.public_key_hex) {
        Ok(v) => v,
        Err(VerifyError::Malformed) => return LicenseCheck::none(LicenseState::Malformed),
        Err(VerifyError::BadSignature) => return LicenseCheck::none(LicenseState::BadSignature),
    };
    let Ok(p) = serde_json::from_value::<LicensePayload>(v) else { return LicenseCheck::none(LicenseState::Malformed) };
    if !valid_payload(&p) {
        return LicenseCheck::none(LicenseState::Malformed);
    }

    let mut expires_at = p.expires_at;
    let mut devices = p.devices.clone();
    let mut status = "active".to_string();

    // A verified feed can revoke/suspend, extend (renew) or re-bind (transfer); it can never exceed maxDevices.
    if let Some(feed) = i.feed {
        if let Ok(fv) = verify_signed(feed, i.public_key_hex) {
            if fv.get("product").and_then(|x| x.as_str()) == Some("trackit") {
                if let Some(e) = fv.get("entries").and_then(|x| x.get(&p.license_id)) {
                    if e.get("seq").and_then(|x| x.as_i64()).unwrap_or(-1) >= p.seq {
                        if let Some(s) = e.get("status").and_then(|x| x.as_str()) {
                            status = s.to_string();
                        }
                        if let Some(x) = e.get("expiresAt") {
                            expires_at = x.as_i64();
                        }
                        if let Some(d) = e.get("devices").and_then(|x| x.as_array()) {
                            if d.len() as u32 <= p.max_devices {
                                devices = d.iter().filter_map(|s| s.as_str().map(String::from)).collect();
                            }
                        }
                    }
                }
            }
        }
    }

    let with_payload = |state: LicenseState, days_left: Option<i64>| LicenseCheck {
        state,
        usable: false,
        payload: Some(p.clone()),
        effective_expires_at: expires_at,
        days_left,
        features: vec![],
    };

    if devices.len() as u32 > p.max_devices {
        return with_payload(LicenseState::Malformed, None);
    }
    if !device_authorised(&p, &devices, i.device_code, i.device_parts) {
        return with_payload(LicenseState::WrongDevice, None);
    }
    match status.as_str() {
        "revoked" => return with_payload(LicenseState::Revoked, None),
        "suspended" => return with_payload(LicenseState::Suspended, None),
        _ => {}
    }

    let floor = i.last_seen.max(p.issued_at);
    if i.now + CLOCK_TOLERANCE_MS < floor {
        return with_payload(LicenseState::ClockRollback, None);
    }

    let days_left = expires_at.map(|e| (((e - i.now) as f64) / DAY as f64).ceil() as i64);
    if let Some(e) = expires_at {
        if i.now > e {
            return with_payload(LicenseState::Expired, days_left);
        }
    }
    if let Some(days) = p.online_check_days {
        let last = i.last_online_ok.unwrap_or(p.issued_at);
        if i.now - last > (days + p.grace_days) * DAY {
            return with_payload(LicenseState::OnlineRequired, days_left);
        }
    }

    let features: Vec<String> = p.features.iter().filter(|f| FEATURES.contains(&f.as_str())).cloned().collect();
    let state = match days_left {
        Some(d) if d <= 14 => LicenseState::Expiring,
        _ => LicenseState::Valid,
    };
    LicenseCheck { state, usable: true, payload: Some(p.clone()), effective_expires_at: expires_at, days_left, features }
}
