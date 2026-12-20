use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const DAY: i64 = 86_400_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Customer {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub notes: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Hist {
    pub ts: i64,
    pub action: String,
    pub seq: u64,
    #[serde(default)]
    pub detail: String,
}

/// Same field names as the original Node Master database, so its records stay readable.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct License {
    pub license_id: String,
    pub customer_id: String,
    pub customer_name: String,
    /// active | suspended | revoked  (expiry is derived: see `effective`)
    pub status: String,
    pub seq: u64,
    pub issued_at: i64,
    pub expires_at: Option<i64>,
    pub duration: String,
    pub devices: Vec<String>,
    pub max_devices: u32,
    pub features: Vec<String>,
    #[serde(default)]
    pub feed_url: String,
    pub online_check_days: Option<u32>,
    pub grace_days: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hw: Option<BTreeMap<String, Vec<String>>>,
    #[serde(default)]
    pub history: Vec<Hist>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    #[serde(default)]
    pub default_feed_url: String,
    #[serde(default = "d_lock")]
    pub auto_lock_minutes: u32,
    #[serde(default)]
    pub last_backup_at: Option<i64>,
    #[serde(default)]
    pub last_feed_export_at: Option<i64>,
}
fn d_lock() -> u32 {
    10
}
impl Default for Settings {
    fn default() -> Self {
        Self { default_feed_url: String::new(), auto_lock_minutes: 10, last_backup_at: None, last_feed_export_at: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct Db {
    #[serde(default)]
    pub customers: BTreeMap<String, Customer>,
    #[serde(default)]
    pub licenses: BTreeMap<String, License>,
    #[serde(default)]
    pub settings: Settings,
}

/// Expiry-aware status shown to the owner.
pub fn effective(l: &License, now: i64) -> &'static str {
    match l.status.as_str() {
        "revoked" => "revoked",
        "suspended" => "suspended",
        _ => match l.expires_at {
            Some(e) if e < now => "expired",
            Some(e) if e - now <= 30 * DAY => "expiring",
            _ => "active",
        },
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenseRow {
    #[serde(flatten)]
    pub license: License,
    pub effective: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenseOut {
    pub license: LicenseRow,
    pub doc: trackit_license::SignedDoc,
    /// `TRACKIT-LIC-1.<base64url>` single-line form (paste into the activation screen).
    pub compact: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IssueRequest {
    pub customer_id: String,
    /// permanent | monthly | quarterly | semiannual | annual | days:N | until:<unix ms>
    pub duration: String,
    pub devices: Vec<String>,
    pub max_devices: u32,
    pub features: Vec<String>,
    #[serde(default)]
    pub feed_url: String,
    pub online_check_days: Option<u32>,
    #[serde(default = "d_grace")]
    pub grace_days: u32,
    #[serde(default)]
    pub hw: Option<BTreeMap<String, Vec<String>>>,
}
fn d_grace() -> u32 {
    30
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceRow {
    pub code: String,
    pub license_id: String,
    pub customer_id: String,
    pub customer_name: String,
    pub effective: &'static str,
    pub expires_at: Option<i64>,
    pub hardware_bound: bool,
    pub last_event: String,
    pub last_event_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dashboard {
    pub customers: usize,
    pub licenses: usize,
    pub active: usize,
    pub expiring: usize,
    pub expired: usize,
    pub suspended: usize,
    pub revoked: usize,
    pub devices: usize,
    pub expiring_soon: Vec<LicenseRow>,
    pub recent: Vec<AuditEntry>,
    pub last_backup_at: Option<i64>,
    pub last_feed_export_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEntry {
    pub n: u64,
    pub ts: i64,
    pub action: String,
    pub data: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditVerdict {
    pub ok: bool,
    pub entries: u64,
    pub bad_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub public_key: String,
    pub created_at: i64,
    pub customers: usize,
    pub licenses: usize,
    pub matches_current_key: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppState {
    pub initialized: bool,
    pub unlocked: bool,
    pub public_key: Option<String>,
    /// DPAPI on Windows; "aes-dev" elsewhere (development only).
    pub protector: String,
    pub locked_out_until: Option<i64>,
    pub auto_lock_minutes: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestCode {
    pub code: String,
    pub parts: Vec<String>,
}
