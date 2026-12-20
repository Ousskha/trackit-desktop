//! License service: the state the Trackit Client keeps (vault-backed) and the operations the
//! desktop shell exposes (status / import / remove / apply feed).

use crate::core::{check_license, parse_license_text, verify_signed, CheckInput, LicenseCheck, LicenseState, SignedDoc};
use crate::hw::DeviceIdentity;
use crate::vault::Vault;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;

/// What kind of build this is. Decided at COMPILE time by the shell's build script, never by a
/// runtime/JS switch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum BuildKind {
    /// Commercial customer build: a valid license is mandatory.
    Release,
    /// Clearly marked test build (UNLICENSED-TEST): the gate is open. Never distributed to customers.
    UnlicensedTest,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
struct VaultData {
    license: Option<SignedDoc>,
    feed: Option<SignedDoc>,
    last_seen: i64,
    last_online_ok: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub check: LicenseCheck,
    pub device: DeviceIdentity,
    pub request_code: String,
    pub build_kind: BuildKind,
    /// true when the app must be locked unless `check.usable`.
    pub enforced: bool,
    pub public_key_configured: bool,
    pub vault_kind: String,
    pub last_online_ok: Option<i64>,
}

pub struct LicenseService {
    vault: Vault,
    device: DeviceIdentity,
    public_key_hex: String,
    kind: BuildKind,
    data: Mutex<VaultData>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ImportError {
    /// Not a Trackit license file.
    Unreadable,
    /// Rejected, with the reason the license check gave.
    Rejected(LicenseState),
    /// An older document for the same license is already installed.
    Older,
    Storage,
}

impl LicenseService {
    pub fn new(vault: Vault, device: DeviceIdentity, public_key_hex: &str, kind: BuildKind) -> Self {
        let data = vault.load().and_then(|b| serde_json::from_slice::<VaultData>(&b).ok()).unwrap_or_default();
        Self { vault, device, public_key_hex: public_key_hex.to_string(), kind, data: Mutex::new(data) }
    }

    pub fn device(&self) -> &DeviceIdentity {
        &self.device
    }

    fn persist(&self, d: &VaultData) -> bool {
        serde_json::to_vec(d).ok().map(|b| self.vault.store(&b).is_ok()).unwrap_or(false)
    }

    fn check_with(&self, d: &VaultData, now: i64) -> LicenseCheck {
        check_license(&CheckInput {
            license: d.license.as_ref(),
            public_key_hex: &self.public_key_hex,
            device_code: &self.device.code,
            device_parts: &self.device.parts,
            now,
            feed: d.feed.as_ref(),
            last_seen: d.last_seen,
            last_online_ok: d.last_online_ok,
        })
    }

    pub fn status(&self, now: i64) -> Status {
        let mut d = self.data.lock().unwrap();
        let check = self.check_with(&d, now);
        // Ratchet the clock forward only while the license is otherwise sane.
        if check.usable && now > d.last_seen {
            d.last_seen = now;
            let snapshot = d.clone();
            self.persist(&snapshot);
        }
        Status {
            check,
            device: self.device.clone(),
            request_code: self.device.request_code(),
            build_kind: self.kind,
            enforced: self.kind == BuildKind::Release,
            public_key_configured: self.public_key_hex.len() == 64,
            vault_kind: self.vault.kind().to_string(),
            last_online_ok: d.last_online_ok,
        }
    }

    pub fn import_text(&self, text: &str, now: i64) -> Result<LicenseCheck, ImportError> {
        let doc = parse_license_text(text).ok_or(ImportError::Unreadable)?;
        let mut d = self.data.lock().unwrap();
        let candidate = CheckInput {
            license: Some(&doc),
            public_key_hex: &self.public_key_hex,
            device_code: &self.device.code,
            device_parts: &self.device.parts,
            now,
            feed: None,
            last_seen: d.last_seen,
            last_online_ok: None,
        };
        let c = check_license(&candidate);
        if !c.usable {
            return Err(ImportError::Rejected(c.state));
        }
        // never accept an older document for the same license than the one installed
        if let Some(cur) = &d.license {
            if let Ok(v) = verify_signed(cur, &self.public_key_hex) {
                let same = v.get("licenseId").and_then(|x| x.as_str()) == c.payload.as_ref().map(|p| p.license_id.as_str());
                let cur_seq = v.get("seq").and_then(|x| x.as_i64()).unwrap_or(0);
                if same && cur_seq > c.payload.as_ref().map(|p| p.seq).unwrap_or(0) {
                    return Err(ImportError::Older);
                }
            }
        }
        let mut next = d.clone();
        next.license = Some(doc);
        next.last_online_ok = Some(now);
        if now > next.last_seen {
            next.last_seen = now;
        }
        if !self.persist(&next) {
            return Err(ImportError::Storage);
        }
        *d = next;
        Ok(self.check_with(&d, now))
    }

    pub fn remove(&self) -> bool {
        let mut d = self.data.lock().unwrap();
        let keep_seen = d.last_seen; // keep the clock floor even after removal
        *d = VaultData { last_seen: keep_seen, ..Default::default() };
        let snapshot = d.clone();
        self.persist(&snapshot)
    }

    /// URL of the signed status feed named by the installed license, if any.
    pub fn feed_url(&self, now: i64) -> Option<String> {
        let d = self.data.lock().unwrap();
        self.check_with(&d, now).payload.and_then(|p| p.feed_url)
    }

    /// Verifies a downloaded feed and, if it is genuine and not older than the stored one, keeps it.
    pub fn apply_feed(&self, feed: SignedDoc, now: i64) -> Result<(), &'static str> {
        let v = verify_signed(&feed, &self.public_key_hex).map_err(|_| "invalid")?;
        if v.get("product").and_then(|x| x.as_str()) != Some("trackit") {
            return Err("invalid");
        }
        let issued = v.get("issuedAt").and_then(|x| x.as_i64()).ok_or("invalid")?;
        let mut d = self.data.lock().unwrap();
        if let Some(cur) = &d.feed {
            if let Ok(cv) = verify_signed(cur, &self.public_key_hex) {
                if cv.get("issuedAt").and_then(|x| x.as_i64()).unwrap_or(0) > issued {
                    return Err("stale");
                }
            }
        }
        let mut next = d.clone();
        next.feed = Some(feed);
        next.last_online_ok = Some(now);
        if !self.persist(&next) {
            return Err("storage");
        }
        *d = next;
        Ok(())
    }
}
