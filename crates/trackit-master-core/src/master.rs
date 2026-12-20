use crate::crypto::{self, check_password_strength, KdfParams};
use crate::error::{err, MasterError, Res};
use crate::model::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use ed25519_dalek::{Signer, SigningKey};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use trackit_license::core::{normalize_device_code, FEATURES};
use trackit_license::vault::Protector;
use trackit_license::SignedDoc;
use zeroize::Zeroizing;

const KEY_ENTROPY: &[u8] = b"trackit-master-key:v1";
const DB_ENTROPY: &[u8] = b"trackit-master-db:v1";
const BACKUP_KIND: &str = "trackit-master-backup";

#[derive(Serialize, Deserialize)]
struct KeyFile {
    v: u8,
    #[serde(rename = "pub")]
    public_key: String,
    kdf: KdfParams,
    salt: String,
    nonce: String,
    ct: String,
}

#[derive(Serialize, Deserialize)]
struct BackupFile {
    kind: String,
    v: u8,
    created_at: i64,
    #[serde(rename = "pub")]
    public_key: String,
    kdf: KdfParams,
    salt: String,
    nonce: String,
    ct: String,
}

#[derive(Serialize, Deserialize)]
struct BackupPayload {
    seed: String,
    db: Db,
    audit: Vec<String>,
}

#[derive(Serialize, Deserialize, Default)]
struct Auth {
    fails: u32,
    until: i64,
}

struct Session {
    seed: Zeroizing<[u8; 32]>,
    audit_key: Zeroizing<[u8; 32]>,
    last_activity: i64,
}

pub struct Master {
    dir: PathBuf,
    protector: Box<dyn Protector>,
    kdf: KdfParams,
    session: Option<Session>,
    clock: Box<dyn Fn() -> i64 + Send + Sync>,
}

fn sys_now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}
fn hex_id(prefix: &str, n: usize) -> String {
    let b = crypto::random::<8>();
    format!("{prefix}-{}", hex::encode_upper(&b)[..n].to_string())
}
fn valid_device(c: &str) -> bool {
    let g: Vec<&str> = c.split('-').collect();
    g.len() == 6 && g[0] == "TK" && g[1..].iter().all(|x| x.len() == 4 && x.bytes().all(|b| b.is_ascii_digit() || (b'A'..=b'F').contains(&b)))
}
fn audit_key(seed: &[u8; 32]) -> Zeroizing<[u8; 32]> {
    Zeroizing::new(Sha256::digest([b"trackit-master-audit:v1".as_slice(), seed].concat()).into())
}
fn pub_of(seed: &[u8; 32]) -> String {
    hex::encode(SigningKey::from_bytes(seed).verifying_key().to_bytes())
}

impl Master {
    pub fn new(dir: PathBuf, protector: Box<dyn Protector>, kdf: KdfParams) -> Self {
        Self { dir, protector, kdf, session: None, clock: Box::new(sys_now) }
    }
    pub fn with_clock(mut self, f: impl Fn() -> i64 + Send + Sync + 'static) -> Self {
        self.clock = Box::new(f);
        self
    }
    fn now(&self) -> i64 {
        (self.clock)()
    }
    fn p(&self, name: &str) -> PathBuf {
        self.dir.join(name)
    }
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /* ---------------------------------------------------------------- files */
    fn write_atomic(&self, path: &Path, bytes: &[u8]) -> Res<()> {
        std::fs::create_dir_all(&self.dir)?;
        let tmp = path.with_extension("tmp");
        std::fs::write(&tmp, bytes)?;
        std::fs::rename(&tmp, path)?;
        Ok(())
    }
    fn read_keyfile(&self) -> Res<KeyFile> {
        let sealed = std::fs::read(self.p("owner-key.v2.vault")).map_err(|_| MasterError::new("not_initialized", "no owner key"))?;
        let plain = self.protector.unprotect(&sealed, KEY_ENTROPY).map_err(|_| MasterError::new("storage_unreadable", "key store cannot be decrypted by this Windows account/machine — restore from your backup"))?;
        Ok(serde_json::from_slice(&plain)?)
    }
    fn write_keyfile(&self, seed: &[u8; 32], password: &str) -> Res<()> {
        let salt = crypto::random::<16>();
        let k = crypto::derive(password, &salt, &self.kdf)?;
        let pubkey = pub_of(seed);
        let (nonce, ct) = crypto::seal(&k, pubkey.as_bytes(), seed)?;
        let kf = KeyFile { v: 2, public_key: pubkey, kdf: self.kdf, salt: hex::encode(salt), nonce: hex::encode(nonce), ct: hex::encode(ct) };
        let sealed = self.protector.protect(&serde_json::to_vec(&kf)?, KEY_ENTROPY)?;
        self.write_atomic(&self.p("owner-key.v2.vault"), &sealed)
    }
    fn open_seed(&self, kf: &KeyFile, password: &str) -> Res<Zeroizing<[u8; 32]>> {
        let salt = hex::decode(&kf.salt).map_err(|_| MasterError::new("data", "salt"))?;
        let k = crypto::derive(password, &salt, &kf.kdf)?;
        let pt = crypto::open(&k, kf.public_key.as_bytes(), &hex::decode(&kf.nonce).unwrap_or_default(), &hex::decode(&kf.ct).unwrap_or_default())?;
        let seed: [u8; 32] = pt.as_slice().try_into().map_err(|_| MasterError::new("data", "seed length"))?;
        if pub_of(&seed) != kf.public_key {
            return err("data", "key mismatch");
        }
        Ok(Zeroizing::new(seed))
    }
    fn load_db(&self) -> Res<Db> {
        match std::fs::read(self.p("db.v2.vault")) {
            Err(_) => Ok(Db::default()),
            Ok(sealed) => {
                let plain = self.protector.unprotect(&sealed, DB_ENTROPY).map_err(|_| MasterError::new("storage_unreadable", "database cannot be decrypted"))?;
                Ok(serde_json::from_slice(&plain)?)
            }
        }
    }
    fn save_db(&self, db: &Db) -> Res<()> {
        let sealed = self.protector.protect(&serde_json::to_vec(db)?, DB_ENTROPY)?;
        self.write_atomic(&self.p("db.v2.vault"), &sealed)
    }
    fn auth(&self) -> Auth {
        std::fs::read(self.p("auth.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }
    fn set_auth(&self, a: &Auth) {
        let _ = self.write_atomic(&self.p("auth.json"), &serde_json::to_vec(a).unwrap_or_default());
    }

    /* ----------------------------------------------------------- state/auth */
    pub fn initialized(&self) -> bool {
        self.p("owner-key.v2.vault").exists()
    }
    pub fn state(&mut self) -> AppState {
        let unlocked = self.is_unlocked();
        let a = self.auth();
        AppState {
            initialized: self.initialized(),
            unlocked,
            public_key: self.read_keyfile().ok().map(|k| k.public_key),
            protector: self.protector.kind().to_string(),
            locked_out_until: (a.until > self.now()).then_some(a.until),
            auto_lock_minutes: self.load_db().map(|d| d.settings.auto_lock_minutes).unwrap_or(10),
        }
    }
    /// Applies the inactivity timeout: a session idle longer than the configured minutes is locked.
    pub fn is_unlocked(&mut self) -> bool {
        if let Some(s) = &self.session {
            let limit = self.load_db().map(|d| d.settings.auto_lock_minutes).unwrap_or(10) as i64 * 60_000;
            if self.now() - s.last_activity > limit {
                self.lock();
            }
        }
        self.session.is_some()
    }
    fn need(&mut self) -> Res<()> {
        if !self.is_unlocked() {
            return err("locked", "unlock Trackit Master first");
        }
        let n = self.now();
        if let Some(s) = self.session.as_mut() {
            s.last_activity = n;
        }
        Ok(())
    }
    fn seed(&self) -> Zeroizing<[u8; 32]> {
        Zeroizing::new(*self.session.as_ref().expect("checked by need()").seed)
    }
    pub fn lock(&mut self) {
        self.session = None; // Zeroizing wipes the key material on drop
    }
    fn start_session(&mut self, seed: Zeroizing<[u8; 32]>) {
        let ak = audit_key(&seed);
        self.session = Some(Session { seed, audit_key: ak, last_activity: self.now() });
    }

    /// First run: creates the permanent owner key LOCALLY. Call this only on the owner's own computer.
    pub fn generate(&mut self, password: &str) -> Res<String> {
        if self.initialized() {
            return err("already_initialized", "an owner key already exists");
        }
        check_password_strength(password)?;
        let seed = Zeroizing::new(crypto::random::<32>());
        self.write_keyfile(&seed, password)?;
        self.save_db(&Db::default())?;
        let pubkey = pub_of(&seed);
        self.start_session(seed);
        self.audit("init", json!({ "pub": pubkey }))?;
        Ok(pubkey)
    }

    pub fn unlock(&mut self, password: &str) -> Res<()> {
        let now = self.now();
        let mut a = self.auth();
        if a.until > now {
            return err("locked_out", format!("{}", (a.until - now) / 1000 + 1));
        }
        let kf = self.read_keyfile()?;
        match self.open_seed(&kf, password) {
            Ok(seed) => {
                let failed = a.fails;
                a = Auth::default();
                self.set_auth(&a);
                self.start_session(seed);
                if failed > 0 {
                    self.audit("auth.failed_attempts_before_unlock", json!({ "count": failed }))?;
                }
                self.audit("unlock", json!({}))?;
                Ok(())
            }
            Err(e) if e.code == "wrong_password" => {
                a.fails += 1;
                if a.fails >= 5 {
                    let wait = (5_000i64 << (a.fails - 5).min(6)).min(300_000);
                    a.until = now + wait;
                }
                self.set_auth(&a);
                Err(e)
            }
            Err(e) => Err(e),
        }
    }

    pub fn change_password(&mut self, old: &str, new: &str) -> Res<()> {
        self.need()?;
        let kf = self.read_keyfile()?;
        let seed = self.open_seed(&kf, old)?;
        check_password_strength(new)?;
        if old == new {
            return err("weak_password", "new password must differ");
        }
        self.write_keyfile(&seed, new)?;
        self.audit("password.change", json!({}))
    }

    /* ---------------------------------------------------------------- audit */
    fn audit(&mut self, action: &str, data: Value) -> Res<()> {
        let s = self.session.as_ref().ok_or_else(|| MasterError::new("locked", ""))?;
        let path = self.p("audit.log");
        let lines: Vec<String> = std::fs::read_to_string(&path).unwrap_or_default().lines().filter(|l| !l.is_empty()).map(String::from).collect();
        let prev = lines.last().and_then(|l| serde_json::from_str::<Value>(l).ok()).and_then(|v| v["mac"].as_str().map(String::from)).unwrap_or_else(|| "GENESIS".into());
        let body = serde_json::to_string(&json!({ "n": lines.len(), "ts": self.now(), "action": action, "data": data }))?;
        let mut mac = Hmac::<Sha256>::new_from_slice(&*s.audit_key).expect("hmac key");
        mac.update(prev.as_bytes());
        mac.update(body.as_bytes());
        let line = serde_json::to_string(&json!({ "body": body, "prev": prev, "mac": hex::encode(mac.finalize().into_bytes()) }))?;
        use std::io::Write;
        std::fs::create_dir_all(&self.dir)?;
        let mut f = std::fs::OpenOptions::new().create(true).append(true).open(path)?;
        writeln!(f, "{line}")?;
        Ok(())
    }
    pub fn audit_verify(&mut self) -> Res<AuditVerdict> {
        self.need()?;
        let key = self.session.as_ref().unwrap().audit_key.clone();
        let text = std::fs::read_to_string(self.p("audit.log")).unwrap_or_default();
        let mut prev = "GENESIS".to_string();
        let mut n = 0u64;
        for line in text.lines().filter(|l| !l.is_empty()) {
            let bad = AuditVerdict { ok: false, entries: n, bad_at: Some(n) };
            let Ok(v) = serde_json::from_str::<Value>(line) else { return Ok(bad) };
            let (Some(body), Some(p), Some(m)) = (v["body"].as_str(), v["prev"].as_str(), v["mac"].as_str()) else { return Ok(bad) };
            let mut mac = Hmac::<Sha256>::new_from_slice(&*key).expect("hmac key");
            mac.update(prev.as_bytes());
            mac.update(body.as_bytes());
            let expect = hex::encode(mac.finalize().into_bytes());
            let idx = serde_json::from_str::<Value>(body).ok().and_then(|b| b["n"].as_u64());
            if p != prev || m != expect || idx != Some(n) {
                return Ok(bad);
            }
            prev = expect;
            n += 1;
        }
        Ok(AuditVerdict { ok: true, entries: n, bad_at: None })
    }
    /// Newest first.
    pub fn audit_list(&mut self, limit: usize) -> Res<Vec<AuditEntry>> {
        self.need()?;
        Ok(self.read_audit(limit))
    }
    fn read_audit(&self, limit: usize) -> Vec<AuditEntry> {
        let text = std::fs::read_to_string(self.p("audit.log")).unwrap_or_default();
        let mut v: Vec<AuditEntry> = text.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()).filter_map(|v| serde_json::from_str(v["body"].as_str()?).ok()).collect();
        v.reverse();
        v.truncate(limit);
        v
    }

    /* -------------------------------------------------------------- signing */
    fn sign(&self, payload: &Value) -> SignedDoc {
        let s = serde_json::to_string(payload).expect("json");
        let sk = SigningKey::from_bytes(&self.seed());
        SignedDoc { trackit: 1, sig: B64.encode(sk.sign(s.as_bytes()).to_bytes()), payload: s }
    }
    fn compact(doc: &SignedDoc) -> String {
        format!("TRACKIT-LIC-1.{}", B64.encode(serde_json::to_vec(doc).expect("json")))
    }
    fn payload(l: &License) -> Value {
        let mut v = json!({
            "v": if l.hw.is_some() { 2 } else { 1 }, "product": "trackit", "licenseId": l.license_id, "customerId": l.customer_id,
            "customerName": l.customer_name, "issuedAt": l.issued_at, "expiresAt": l.expires_at, "devices": l.devices,
            "maxDevices": l.max_devices, "features": l.features, "seq": l.seq, "onlineCheckDays": l.online_check_days, "graceDays": l.grace_days,
        });
        if !l.feed_url.is_empty() {
            v["feedUrl"] = json!(l.feed_url);
        }
        if let Some(hw) = &l.hw {
            v["hw"] = json!(hw);
        }
        v
    }
    fn out(&self, l: &License) -> LicenseOut {
        let doc = self.sign(&Self::payload(l));
        LicenseOut { compact: Self::compact(&doc), doc, license: LicenseRow { effective: effective(l, self.now()), license: l.clone() } }
    }

    /* ------------------------------------------------------------ customers */
    pub fn customers(&mut self) -> Res<Vec<Customer>> {
        self.need()?;
        let mut v: Vec<_> = self.load_db()?.customers.into_values().collect();
        v.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(v)
    }
    pub fn add_customer(&mut self, name: &str, phone: &str, email: &str, notes: &str) -> Res<Customer> {
        self.need()?;
        if name.trim().is_empty() {
            return err("name_required", "customer name required");
        }
        let mut db = self.load_db()?;
        let c = Customer { id: hex_id("C", 8), name: name.trim().into(), phone: phone.trim().into(), email: email.trim().into(), notes: notes.into(), created_at: self.now() };
        db.customers.insert(c.id.clone(), c.clone());
        self.save_db(&db)?;
        self.audit("customer.add", json!({ "id": c.id }))?;
        Ok(c)
    }
    pub fn update_customer(&mut self, id: &str, name: &str, phone: &str, email: &str, notes: &str) -> Res<Customer> {
        self.need()?;
        if name.trim().is_empty() {
            return err("name_required", "customer name required");
        }
        let mut db = self.load_db()?;
        let c = db.customers.get_mut(id).ok_or_else(|| MasterError::new("unknown_customer", id))?;
        (c.name, c.phone, c.email, c.notes) = (name.trim().into(), phone.trim().into(), email.trim().into(), notes.into());
        let c = c.clone();
        self.save_db(&db)?;
        self.audit("customer.update", json!({ "id": id }))?;
        Ok(c)
    }
    pub fn delete_customer(&mut self, id: &str) -> Res<()> {
        self.need()?;
        let mut db = self.load_db()?;
        if db.licenses.values().any(|l| l.customer_id == id) {
            return err("customer_has_licenses", "a customer with licenses cannot be deleted (revoke the licenses instead)");
        }
        if db.customers.remove(id).is_none() {
            return err("unknown_customer", id);
        }
        self.save_db(&db)?;
        self.audit("customer.delete", json!({ "id": id }))
    }

    /* ------------------------------------------------------------- licenses */
    fn expiry(duration: &str, now: i64, base: i64) -> Res<Option<i64>> {
        let days = match duration {
            "permanent" => return Ok(None),
            "monthly" => 30,
            "quarterly" => 91,
            "semiannual" => 182,
            "annual" => 365,
            d if d.starts_with("days:") => d[5..].parse::<i64>().ok().filter(|n| (1..=36_500).contains(n)).ok_or_else(|| MasterError::new("bad_duration", d))?,
            d if d.starts_with("until:") => {
                let t = d[6..].parse::<i64>().map_err(|_| MasterError::new("bad_duration", d))?;
                if t <= now {
                    return err("bad_duration", "expiry date must be in the future");
                }
                return Ok(Some(t));
            }
            d => return err("bad_duration", d),
        };
        Ok(Some(base + days * DAY))
    }
    fn check_features(f: &[String]) -> Res<()> {
        if f.is_empty() {
            return err("bad_features", "at least one module");
        }
        for x in f {
            if !FEATURES.contains(&x.as_str()) {
                return err("bad_features", x.clone());
            }
        }
        Ok(())
    }
    fn check_feed_url(u: &str) -> Res<()> {
        if !u.is_empty() && !(u.starts_with("https://") && u.len() > 10 && !u.contains(char::is_whitespace)) {
            return err("bad_feed_url", "feed URL must be https://…");
        }
        Ok(())
    }
    pub fn issue(&mut self, r: IssueRequest) -> Res<LicenseOut> {
        self.need()?;
        let now = self.now();
        let mut db = self.load_db()?;
        let c = db.customers.get(&r.customer_id).ok_or_else(|| MasterError::new("unknown_customer", r.customer_id.clone()))?;
        let devices: Vec<String> = r.devices.iter().map(|d| normalize_device_code(d)).collect();
        if devices.is_empty() {
            return err("device_required", "at least one device code");
        }
        if let Some(bad) = devices.iter().find(|d| !valid_device(d)) {
            return err("bad_device", bad.clone());
        }
        if !(1..=50).contains(&r.max_devices) || devices.len() as u32 > r.max_devices {
            return err("device_limit", "devices exceed maxDevices");
        }
        let mut dedup = devices.clone();
        dedup.sort();
        dedup.dedup();
        if dedup.len() != devices.len() {
            return err("bad_device", "duplicate device");
        }
        Self::check_features(&r.features)?;
        Self::check_feed_url(&r.feed_url)?;
        if r.online_check_days.map_or(false, |d| !(1..=365).contains(&d)) || r.grace_days > 365 {
            return err("bad_period", "online check / grace days out of range");
        }
        let hw = r.hw.map(|m| m.into_iter().map(|(k, v)| (normalize_device_code(&k), v)).collect::<BTreeMap<_, _>>());
        if let Some(h) = &hw {
            if h.iter().any(|(k, v)| !devices.contains(k) || v.len() != 5) {
                return err("bad_hw", "hardware record must belong to a listed device and have 5 parts");
            }
        }
        let l = License {
            license_id: hex_id("L", 10), customer_id: c.id.clone(), customer_name: c.name.clone(), status: "active".into(), seq: 1, issued_at: now,
            expires_at: Self::expiry(&r.duration, now, now)?, duration: r.duration.clone(), devices, max_devices: r.max_devices, features: r.features,
            feed_url: r.feed_url, online_check_days: r.online_check_days, grace_days: r.grace_days, hw,
            history: vec![Hist { ts: now, action: "issue".into(), seq: 1, detail: r.duration }],
        };
        db.licenses.insert(l.license_id.clone(), l.clone());
        self.save_db(&db)?;
        self.audit("license.issue", json!({ "licenseId": l.license_id, "customerId": l.customer_id, "duration": l.duration, "devices": l.devices }))?;
        Ok(self.out(&l))
    }

    fn mutate(&mut self, id: &str, action: &str, f: impl FnOnce(&mut License, &mut Db) -> Res<String>) -> Res<LicenseOut> {
        self.need()?;
        let now = self.now();
        let mut db = self.load_db()?;
        let mut l = db.licenses.get(id).cloned().ok_or_else(|| MasterError::new("unknown_license", id))?;
        let detail = f(&mut l, &mut db)?;
        if let Some(c) = db.customers.get(&l.customer_id) {
            l.customer_name = c.name.clone();
        }
        l.seq += 1;
        l.history.push(Hist { ts: now, action: action.into(), seq: l.seq, detail: detail.clone() });
        db.licenses.insert(id.into(), l.clone());
        self.save_db(&db)?;
        self.audit(&format!("license.{action}"), json!({ "licenseId": id, "seq": l.seq, "detail": detail }))?;
        Ok(self.out(&l))
    }
    pub fn renew(&mut self, id: &str, duration: &str) -> Res<LicenseOut> {
        let now = self.now();
        let d = duration.to_string();
        self.mutate(id, "renew", move |l, _| {
            if l.status == "revoked" {
                return err("revoked", "revoked licenses cannot be renewed");
            }
            let base = l.expires_at.filter(|e| *e > now).unwrap_or(now);
            l.expires_at = Self::expiry(&d, now, base)?;
            l.status = "active".into();
            Ok(d)
        })
    }
    pub fn set_features(&mut self, id: &str, features: Vec<String>) -> Res<LicenseOut> {
        Self::check_features(&features)?;
        self.mutate(id, "features", move |l, _| {
            if l.status == "revoked" {
                return err("revoked", "license is revoked");
            }
            l.features = features.clone();
            Ok(features.join(","))
        })
    }
    pub fn set_max_devices(&mut self, id: &str, n: u32) -> Res<LicenseOut> {
        self.mutate(id, "maxDevices", move |l, _| {
            if l.status == "revoked" {
                return err("revoked", "license is revoked");
            }
            if !(1..=50).contains(&n) || (n as usize) < l.devices.len() {
                return err("device_limit", "limit below the number of authorised devices");
            }
            l.max_devices = n;
            Ok(n.to_string())
        })
    }
    pub fn suspend(&mut self, id: &str) -> Res<LicenseOut> {
        self.mutate(id, "suspend", |l, _| {
            if l.status == "revoked" {
                return err("revoked", "already revoked");
            }
            l.status = "suspended".into();
            Ok(String::new())
        })
    }
    pub fn resume(&mut self, id: &str) -> Res<LicenseOut> {
        self.mutate(id, "resume", |l, _| {
            if l.status == "revoked" {
                return err("revoked", "already revoked");
            }
            l.status = "active".into();
            Ok(String::new())
        })
    }
    pub fn revoke(&mut self, id: &str) -> Res<LicenseOut> {
        self.mutate(id, "revoke", |l, _| {
            l.status = "revoked".into();
            Ok(String::new())
        })
    }
    /// Replace one authorised device by another (e.g. new PC). `new_parts` = hardware parts from the new PC's request code.
    pub fn transfer(&mut self, id: &str, old: &str, new: &str, new_parts: Option<Vec<String>>) -> Res<LicenseOut> {
        let (old, new) = (normalize_device_code(old), normalize_device_code(new));
        if !valid_device(&new) {
            return err("bad_device", new);
        }
        self.mutate(id, "transfer", move |l, _| {
            if l.status == "revoked" {
                return err("revoked", "license is revoked");
            }
            if !l.devices.contains(&old) {
                return err("device_not_on_license", old.clone());
            }
            if new != old && l.devices.contains(&new) {
                return err("bad_device", "new device already on the license");
            }
            for d in l.devices.iter_mut() {
                if *d == old {
                    *d = new.clone();
                }
            }
            if let Some(h) = l.hw.as_mut() {
                h.remove(&old);
            }
            if let Some(p) = new_parts {
                if p.len() != 5 {
                    return err("bad_hw", "5 hardware parts required");
                }
                l.hw.get_or_insert_with(BTreeMap::new).insert(new.clone(), p);
            }
            Ok(format!("{old} -> {new}"))
        })
    }
    pub fn add_device(&mut self, id: &str, code: &str, parts: Option<Vec<String>>) -> Res<LicenseOut> {
        let code = normalize_device_code(code);
        if !valid_device(&code) {
            return err("bad_device", code);
        }
        self.mutate(id, "addDevice", move |l, _| {
            if l.status == "revoked" {
                return err("revoked", "license is revoked");
            }
            if l.devices.contains(&code) {
                return err("bad_device", "already on the license");
            }
            if l.devices.len() as u32 >= l.max_devices {
                return err("device_limit", "device limit reached");
            }
            l.devices.push(code.clone());
            if let Some(p) = parts {
                if p.len() != 5 {
                    return err("bad_hw", "5 hardware parts required");
                }
                l.hw.get_or_insert_with(BTreeMap::new).insert(code.clone(), p);
            }
            Ok(code)
        })
    }
    pub fn remove_device(&mut self, id: &str, code: &str) -> Res<LicenseOut> {
        let code = normalize_device_code(code);
        self.mutate(id, "removeDevice", move |l, _| {
            if l.devices.len() <= 1 {
                return err("device_required", "a license needs at least one device (revoke it instead)");
            }
            if !l.devices.contains(&code) {
                return err("device_not_on_license", code.clone());
            }
            l.devices.retain(|d| *d != code);
            if let Some(h) = l.hw.as_mut() {
                h.remove(&code);
            }
            Ok(code)
        })
    }
    pub fn licenses(&mut self, status: Option<&str>, q: Option<&str>) -> Res<Vec<LicenseRow>> {
        self.need()?;
        let now = self.now();
        let q = q.map(|s| s.to_lowercase()).filter(|s| !s.is_empty());
        let mut v: Vec<LicenseRow> = self
            .load_db()?
            .licenses
            .into_values()
            .map(|l| LicenseRow { effective: effective(&l, now), license: l })
            .filter(|r| status.map_or(true, |s| s.is_empty() || r.effective == s))
            .filter(|r| q.as_ref().map_or(true, |q| format!("{} {} {}", r.license.license_id, r.license.customer_name, r.license.devices.join(" ")).to_lowercase().contains(q)))
            .collect();
        v.sort_by(|a, b| b.license.issued_at.cmp(&a.license.issued_at));
        Ok(v)
    }
    /// Current signed document for a license (re-signs the stored record; same seq).
    pub fn license_out(&mut self, id: &str) -> Res<LicenseOut> {
        self.need()?;
        let l = self.load_db()?.licenses.get(id).cloned().ok_or_else(|| MasterError::new("unknown_license", id))?;
        self.audit("license.export", json!({ "licenseId": id, "seq": l.seq }))?;
        Ok(self.out(&l))
    }
    pub fn devices(&mut self) -> Res<Vec<DeviceRow>> {
        self.need()?;
        let now = self.now();
        let mut rows = vec![];
        for l in self.load_db()?.licenses.values() {
            let last = l.history.last().cloned().unwrap_or(Hist { ts: l.issued_at, action: "issue".into(), seq: 1, detail: String::new() });
            for d in &l.devices {
                rows.push(DeviceRow {
                    code: d.clone(), license_id: l.license_id.clone(), customer_id: l.customer_id.clone(), customer_name: l.customer_name.clone(), effective: effective(l, now),
                    expires_at: l.expires_at, hardware_bound: l.hw.as_ref().map_or(false, |h| h.contains_key(d)), last_event: last.action.clone(), last_event_at: last.ts,
                });
            }
        }
        rows.sort_by(|a, b| a.customer_name.to_lowercase().cmp(&b.customer_name.to_lowercase()).then(a.code.cmp(&b.code)));
        Ok(rows)
    }

    /* ------------------------------------------------------------ dashboard */
    pub fn dashboard(&mut self) -> Res<Dashboard> {
        self.need()?;
        let now = self.now();
        let db = self.load_db()?;
        let rows: Vec<LicenseRow> = db.licenses.values().map(|l| LicenseRow { effective: effective(l, now), license: l.clone() }).collect();
        let n = |s: &str| rows.iter().filter(|r| r.effective == s).count();
        let mut soon: Vec<LicenseRow> = rows.iter().filter(|r| r.effective == "expiring").cloned().collect();
        soon.sort_by_key(|r| r.license.expires_at);
        soon.truncate(8);
        Ok(Dashboard {
            customers: db.customers.len(), licenses: rows.len(), active: n("active"), expiring: n("expiring"), expired: n("expired"), suspended: n("suspended"), revoked: n("revoked"),
            devices: rows.iter().filter(|r| r.effective != "revoked").map(|r| r.license.devices.len()).sum(), expiring_soon: soon, recent: self.read_audit(8),
            last_backup_at: db.settings.last_backup_at, last_feed_export_at: db.settings.last_feed_export_at,
        })
    }

    /* ----------------------------------------------------------------- feed */
    /// Signed status feed (renewals, suspension, revocation, device transfers). Publish on any static host.
    pub fn build_feed(&mut self) -> Res<SignedDoc> {
        self.need()?;
        let now = self.now();
        let mut entries = serde_json::Map::new();
        for l in self.load_db()?.licenses.values() {
            entries.insert(l.license_id.clone(), json!({ "status": l.status, "seq": l.seq, "expiresAt": l.expires_at, "devices": l.devices }));
        }
        Ok(self.sign(&json!({ "v": 1, "product": "trackit", "issuedAt": now, "entries": entries })))
    }
    /// Builds the feed and records the export in the audit log + dashboard.
    pub fn export_feed(&mut self) -> Res<SignedDoc> {
        let doc = self.build_feed()?;
        let mut db = self.load_db()?;
        db.settings.last_feed_export_at = Some(self.now());
        self.save_db(&db)?;
        self.audit("feed.export", json!({ "entries": db.licenses.len() }))?;
        Ok(doc)
    }

    /* ------------------------------------------------------------- settings */
    pub fn settings(&mut self) -> Res<Settings> {
        self.need()?;
        Ok(self.load_db()?.settings)
    }
    pub fn set_settings(&mut self, default_feed_url: &str, auto_lock_minutes: u32) -> Res<Settings> {
        self.need()?;
        Self::check_feed_url(default_feed_url)?;
        if !(1..=240).contains(&auto_lock_minutes) {
            return err("bad_period", "auto-lock 1–240 minutes");
        }
        let mut db = self.load_db()?;
        db.settings.default_feed_url = default_feed_url.into();
        db.settings.auto_lock_minutes = auto_lock_minutes;
        self.save_db(&db)?;
        self.audit("settings.update", json!({ "autoLockMinutes": auto_lock_minutes }))?;
        Ok(db.settings)
    }

    /* --------------------------------------------------------------- backup */
    /// Encrypted backup (key + database + audit log) under a SEPARATE backup password. Requires re-entering the owner password.
    pub fn export_backup(&mut self, owner_password: &str, backup_password: &str) -> Res<Vec<u8>> {
        self.need()?;
        let kf = self.read_keyfile()?;
        let seed = self.open_seed(&kf, owner_password)?;
        check_password_strength(backup_password)?;
        if backup_password == owner_password {
            return err("same_password", "the backup password must differ from the owner password");
        }
        let payload = BackupPayload {
            seed: hex::encode(*seed),
            db: self.load_db()?,
            audit: std::fs::read_to_string(self.p("audit.log")).unwrap_or_default().lines().filter(|l| !l.is_empty()).map(String::from).collect(),
        };
        let salt = crypto::random::<16>();
        let k = crypto::derive(backup_password, &salt, &self.kdf)?;
        let aad = format!("{BACKUP_KIND}:v1|{}", kf.public_key);
        let (nonce, ct) = crypto::seal(&k, aad.as_bytes(), &serde_json::to_vec(&payload)?)?;
        let file = BackupFile { kind: BACKUP_KIND.into(), v: 1, created_at: self.now(), public_key: kf.public_key.clone(), kdf: self.kdf, salt: hex::encode(salt), nonce: hex::encode(nonce), ct: hex::encode(ct) };
        let bytes = serde_json::to_vec_pretty(&file)?;
        let mut db = self.load_db()?;
        db.settings.last_backup_at = Some(self.now());
        self.save_db(&db)?;
        self.audit("backup.export", json!({ "pub": kf.public_key }))?;
        Ok(bytes)
    }
    fn open_backup(bytes: &[u8], password: &str) -> Res<(BackupFile, BackupPayload, Zeroizing<[u8; 32]>)> {
        let f: BackupFile = serde_json::from_slice(bytes).map_err(|_| MasterError::new("bad_backup", "not a Trackit Master backup"))?;
        if f.kind != BACKUP_KIND || f.v != 1 {
            return err("bad_backup", "unsupported backup");
        }
        let salt = hex::decode(&f.salt).map_err(|_| MasterError::new("bad_backup", "salt"))?;
        let k = crypto::derive(password, &salt, &f.kdf)?;
        let aad = format!("{BACKUP_KIND}:v1|{}", f.public_key);
        let pt = crypto::open(&k, aad.as_bytes(), &hex::decode(&f.nonce).unwrap_or_default(), &hex::decode(&f.ct).unwrap_or_default())?;
        let p: BackupPayload = serde_json::from_slice(&pt).map_err(|_| MasterError::new("bad_backup", "payload"))?;
        let seed: [u8; 32] = hex::decode(&p.seed).ok().and_then(|b| b.try_into().ok()).ok_or_else(|| MasterError::new("bad_backup", "seed"))?;
        if pub_of(&seed) != f.public_key {
            return err("bad_backup", "key does not match the backup header");
        }
        Ok((f, p, Zeroizing::new(seed)))
    }
    /// Decrypts and checks a backup without restoring anything (a "restore test"). Works locked or unlocked.
    pub fn verify_backup(&self, bytes: &[u8], backup_password: &str) -> Res<BackupInfo> {
        let (f, p, _) = Self::open_backup(bytes, backup_password)?;
        let current = self.read_keyfile().ok().map(|k| k.public_key == f.public_key);
        Ok(BackupInfo { public_key: f.public_key, created_at: f.created_at, customers: p.db.customers.len(), licenses: p.db.licenses.len(), matches_current_key: current })
    }
    /// Restore on a NEW installation (no key present). Sets a new owner password and re-protects the key with this Windows account's DPAPI.
    pub fn restore_backup(&mut self, bytes: &[u8], backup_password: &str, new_owner_password: &str) -> Res<String> {
        if self.initialized() {
            return err("already_initialized", "this installation already has an owner key; restore only works on a fresh installation");
        }
        check_password_strength(new_owner_password)?;
        let (f, p, seed) = Self::open_backup(bytes, backup_password)?;
        self.write_keyfile(&seed, new_owner_password)?;
        self.save_db(&p.db)?;
        let mut log = p.audit.join("\n");
        if !log.is_empty() {
            log.push('\n');
        }
        std::fs::write(self.p("audit.log"), log)?;
        self.start_session(seed);
        self.audit("backup.restore", json!({ "pub": f.public_key, "backupCreatedAt": f.created_at }))?;
        Ok(f.public_key)
    }
}

/// Parses `TKR1.<base64url JSON>` produced by the Client's activation screen.
pub fn parse_request_code(text: &str) -> Res<RequestCode> {
    let t = text.trim();
    let body = t.strip_prefix("TKR1.").ok_or_else(|| MasterError::new("bad_request_code", "must start with TKR1."))?;
    let v: Value = B64.decode(body.trim()).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(|| MasterError::new("bad_request_code", "unreadable"))?;
    let code = normalize_device_code(v["code"].as_str().unwrap_or(""));
    let parts: Vec<String> = v["parts"].as_array().map(|a| a.iter().map(|x| x.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default();
    if !valid_device(&code) || parts.len() != 5 || parts.iter().any(|p| !p.is_empty() && !(p.len() == 16 && p.chars().all(|c| c.is_ascii_hexdigit()))) {
        return err("bad_request_code", "invalid device code or hardware parts");
    }
    Ok(RequestCode { code, parts })
}
