//! Device identity.
//!
//! Windows: MachineGuid (registry), SMBIOS system UUID / baseboard / processor id (raw firmware
//! table), and the system volume serial. Other platforms (development & CI on Linux only) use
//! /etc/machine-id and are flagged `native = false`.
//!
//! * `code()`  — the `TK-XXXX-…` device ID customers send to the owner. It is derived from the
//!   *stable core* (MachineGuid + SMBIOS UUID) so v1 licenses (exact code match) keep working.
//! * `parts`   — slot-ordered component hashes used by v2 licenses for tolerant matching.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};

/// Slot order is part of the license format. Never reorder.
pub const SLOTS: [&str; 5] = ["machine_guid", "smbios_uuid", "board", "cpu", "disk"];

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RawComponents {
    pub machine_guid: Option<String>,
    pub smbios_uuid: Option<String>,
    pub board: Option<String>,
    pub cpu: Option<String>,
    pub disk: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceIdentity {
    pub code: String,
    pub parts: Vec<String>,
    /// true only when read from real Windows APIs.
    pub native: bool,
    /// fewer than 3 usable components (typical of some VMs): binding is weaker.
    pub low_entropy: bool,
}

const PLACEHOLDERS: [&str; 20] = [
    "default string", "to be filled by o.e.m.", "to be filled by oem", "o.e.m.", "oem", "none", "n/a", "not specified", "not applicable",
    "system serial number", "base board serial number", "chassis serial number", "serial number", "unknown", "invalid", "default",
    "0", "123456789", "1234567890", "0123456789",
];

/// One normalisation for every identifier, applied before hashing: trim, lowercase, drop GUID braces,
/// collapse inner whitespace. Blank values, vendor placeholders ("To be filled by O.E.M.") and
/// constant-looking values (all zeros / all F / one repeated character) are NOT identifiers → `None`.
pub fn normalize(v: &str) -> Option<String> {
    let s: String = v.trim().trim_matches(|c| c == '{' || c == '}').split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
    let flat: Vec<char> = s.chars().filter(|c| *c != '-' && *c != ' ').collect();
    if s.is_empty() || PLACEHOLDERS.contains(&s.as_str()) || flat.is_empty() || flat.iter().all(|c| *c == flat[0]) {
        None
    } else {
        Some(s)
    }
}

fn clean(v: &Option<String>) -> Option<String> {
    normalize(v.as_deref()?)
}

/// Board is "product|serial". A product name alone is shared by every machine of that model, so the
/// slot only counts when a real (non-placeholder) serial exists.
fn clean_board(v: &Option<String>) -> Option<String> {
    let raw = v.as_deref()?;
    let (product, serial) = raw.split_once('|').unwrap_or((raw, ""));
    let serial = normalize(serial)?;
    Some(format!("{}|{}", normalize(product).unwrap_or_default(), serial))
}

fn h(prefix: &str, value: &str) -> String {
    hex::encode(Sha256::digest(format!("{prefix}{value}").as_bytes()))
}

impl DeviceIdentity {
    pub fn from_components(c: &RawComponents, native: bool) -> Self {
        let vals = [clean(&c.machine_guid), clean(&c.smbios_uuid), clean_board(&c.board), clean(&c.cpu), clean(&c.disk)];
        let parts: Vec<String> = SLOTS
            .iter()
            .zip(vals.iter())
            .map(|(slot, v)| v.as_ref().map(|v| h(&format!("trackit-hw:{slot}:"), v)[..16].to_string()).unwrap_or_default())
            .collect();
        // stable core: MachineGuid + SMBIOS UUID (UUID may be absent on some machines)
        let core = format!("{}|{}", vals[0].clone().unwrap_or_default(), vals[1].clone().unwrap_or_default());
        let digest = h("trackit-device:", &core)[..20].to_uppercase();
        let code = format!(
            "TK-{}",
            digest.as_bytes().chunks(4).map(|c| std::str::from_utf8(c).unwrap()).collect::<Vec<_>>().join("-")
        );
        let usable = parts.iter().filter(|p| !p.is_empty()).count();
        Self { code, parts, native, low_entropy: usable < 3 }
    }

    /// Request code for the owner (consumed by Trackit Master): `TKR1.` + base64url(JSON).
    pub fn request_code(&self) -> String {
        let j = serde_json::json!({ "v": 1, "code": self.code, "parts": self.parts });
        format!("TKR1.{}", URL_SAFE_NO_PAD.encode(j.to_string()))
    }
}

/* ---------------- SMBIOS parsing (pure, unit-tested) ---------------- */

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Smbios {
    pub system_uuid: Option<String>,
    pub board: Option<String>,
    pub cpu_id: Option<String>,
}

fn string_at(strings: &[u8], idx: u8) -> Option<String> {
    if idx == 0 {
        return None;
    }
    strings.split(|b| *b == 0).nth(idx as usize - 1).map(|s| String::from_utf8_lossy(s).trim().to_string())
}

/// Parses the SMBIOS structure table (the bytes *after* the 8-byte RawSMBIOSData header).
pub fn parse_smbios(table: &[u8]) -> Smbios {
    let mut out = Smbios::default();
    let mut i = 0usize;
    while i + 4 <= table.len() {
        let typ = table[i];
        let len = table[i + 1] as usize;
        if len < 4 || i + len > table.len() {
            break;
        }
        let formatted = &table[i..i + len];
        // string set: ends with a double NUL
        let mut j = i + len;
        while j + 1 < table.len() && !(table[j] == 0 && table[j + 1] == 0) {
            j += 1;
        }
        let strings = &table[(i + len).min(table.len())..j.min(table.len())];
        match typ {
            1 if len >= 25 => {
                let u = &formatted[8..24];
                if !(u.iter().all(|b| *b == 0) || u.iter().all(|b| *b == 0xFF)) {
                    // SMBIOS >= 2.6: first three fields are little-endian
                    out.system_uuid = Some(format!(
                        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
                        u[3], u[2], u[1], u[0], u[5], u[4], u[7], u[6], u[8], u[9], u[10], u[11], u[12], u[13], u[14], u[15]
                    ));
                }
            }
            2 if len >= 8 && out.board.is_none() => {
                let product = string_at(strings, formatted[5]).unwrap_or_default();
                let serial = string_at(strings, formatted[7]).unwrap_or_default();
                let v = format!("{product}|{serial}");
                if v != "|" {
                    out.board = Some(v);
                }
            }
            4 if len >= 16 && out.cpu_id.is_none() => {
                let id = &formatted[8..16];
                if !id.iter().all(|b| *b == 0) {
                    out.cpu_id = Some(hex::encode(id));
                }
            }
            127 => break,
            _ => {}
        }
        i = j + 2;
    }
    out
}

/* ---------------- collection ---------------- */

#[cfg(windows)]
mod win {
    use super::*;
    use windows_sys::Win32::Storage::FileSystem::GetVolumeInformationW;
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    /// RRF_SUBKEY_WOW64_64KEY (not exported by windows-sys): read the 64-bit registry view.
    const RRF_SUBKEY_WOW64_64KEY: u32 = 0x0001_0000;
    use windows_sys::Win32::System::SystemInformation::GetSystemFirmwareTable;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn machine_guid() -> Option<String> {
        unsafe {
            let sub = wide("SOFTWARE\\Microsoft\\Cryptography");
            let val = wide("MachineGuid");
            let mut size: u32 = 0;
            let flags = RRF_RT_REG_SZ | RRF_SUBKEY_WOW64_64KEY;
            if RegGetValueW(HKEY_LOCAL_MACHINE, sub.as_ptr(), val.as_ptr(), flags, std::ptr::null_mut(), std::ptr::null_mut(), &mut size) != 0
                || size == 0
            {
                return None;
            }
            let mut buf = vec![0u16; (size as usize + 1) / 2];
            if RegGetValueW(HKEY_LOCAL_MACHINE, sub.as_ptr(), val.as_ptr(), flags, std::ptr::null_mut(), buf.as_mut_ptr() as *mut _, &mut size) != 0 {
                return None;
            }
            let end = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
            Some(String::from_utf16_lossy(&buf[..end]))
        }
    }

    fn smbios() -> Smbios {
        unsafe {
            let sig = u32::from_be_bytes(*b"RSMB");
            let size = GetSystemFirmwareTable(sig, 0, std::ptr::null_mut(), 0);
            if size < 8 {
                return Smbios::default();
            }
            let mut buf = vec![0u8; size as usize];
            let got = GetSystemFirmwareTable(sig, 0, buf.as_mut_ptr() as *mut _, size);
            if got < 8 || got as usize > buf.len() {
                return Smbios::default();
            }
            // RawSMBIOSData: u8 method, u8 major, u8 minor, u8 dmi rev, u32 length, then the table
            let len = u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]) as usize;
            let end = (8 + len).min(got as usize);
            parse_smbios(&buf[8..end])
        }
    }

    fn system_volume_serial() -> Option<String> {
        unsafe {
            let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
            let root = wide(&format!("{drive}\\"));
            let mut serial: u32 = 0;
            let ok = GetVolumeInformationW(root.as_ptr(), std::ptr::null_mut(), 0, &mut serial, std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), 0);
            if ok != 0 && serial != 0 {
                Some(format!("{serial:08x}"))
            } else {
                None
            }
        }
    }

    pub fn collect() -> DeviceIdentity {
        let s = smbios();
        let c = RawComponents { machine_guid: machine_guid(), smbios_uuid: s.system_uuid, board: s.board, cpu: s.cpu_id, disk: system_volume_serial() };
        DeviceIdentity::from_components(&c, true)
    }
}

/// Reads this machine's identity.
#[cfg(windows)]
pub fn collect() -> DeviceIdentity {
    win::collect()
}

/// NON-WINDOWS (development/CI only): /etc/machine-id. Never a production identity.
#[cfg(not(windows))]
pub fn collect() -> DeviceIdentity {
    let id = std::fs::read_to_string("/etc/machine-id").or_else(|_| std::fs::read_to_string("/var/lib/dbus/machine-id")).ok();
    let c = RawComponents { machine_guid: id, ..Default::default() };
    DeviceIdentity::from_components(&c, false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn type1(uuid: [u8; 16]) -> Vec<u8> {
        let mut s = vec![1u8, 27, 0x01, 0x00, 1, 2, 3, 4];
        s.extend_from_slice(&uuid);
        s.extend_from_slice(&[6, 5, 6]); // wake-up type, SKU, family idx (padding to len 27)
        s.extend_from_slice(b"Acme\0PC\0\0");
        s
    }
    fn type2() -> Vec<u8> {
        let mut s = vec![2u8, 8, 0x02, 0x00, 1, 2, 3, 4];
        s.extend_from_slice(b"AcmeBoards\0B450-X\0v1\0SN12345\0\0");
        s
    }
    fn type4() -> Vec<u8> {
        let mut s = vec![4u8, 20, 0x04, 0x00, 1, 3, 0xB3, 0x00];
        s.extend_from_slice(&[0xA9, 0x06, 0x08, 0x00, 0xFF, 0xFB, 0x8B, 0x17]); // processor id at 8..16
        s.extend_from_slice(&[0u8; 4]);
        s.extend_from_slice(b"Acme CPU\0\0");
        s
    }
    fn table() -> Vec<u8> {
        let uuid = [0x33, 0x22, 0x11, 0x00, 0x55, 0x44, 0x77, 0x66, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff];
        let mut t = type1(uuid);
        t.extend(type2());
        t.extend(type4());
        t.extend_from_slice(&[127, 4, 0, 0, 0, 0]);
        t
    }

    #[test]
    fn parses_uuid_board_and_cpu_from_smbios() {
        let s = parse_smbios(&table());
        assert_eq!(s.system_uuid.as_deref(), Some("00112233-4455-6677-8899-aabbccddeeff"));
        assert_eq!(s.board.as_deref(), Some("B450-X|SN12345"));
        assert_eq!(s.cpu_id.as_deref(), Some("a906080 0fffb8b17".replace(' ', "").as_str()));
    }

    #[test]
    fn rejects_blank_uuid_and_survives_garbage() {
        assert_eq!(parse_smbios(&type1([0u8; 16])).system_uuid, None);
        assert_eq!(parse_smbios(&type1([0xFF; 16])).system_uuid, None);
        for n in 0..200usize {
            let junk: Vec<u8> = (0..n).map(|i| (i * 37 % 251) as u8).collect();
            let _ = parse_smbios(&junk); // must never panic
        }
        let t = table();
        for cut in 0..t.len() {
            let _ = parse_smbios(&t[..cut]);
        }
    }

    fn comps() -> RawComponents {
        RawComponents {
            machine_guid: Some("11111111-2222-3333-4444-555555555555".into()),
            smbios_uuid: Some("00112233-4455-6677-8899-aabbccddeeff".into()),
            board: Some("B450-X|SN12345".into()),
            cpu: Some("a9060800fffb8b17".into()),
            disk: Some("a1b2c3d4".into()),
        }
    }

    #[test]
    fn device_code_is_stable_and_shaped_like_v1_codes() {
        let a = DeviceIdentity::from_components(&comps(), true);
        let b = DeviceIdentity::from_components(&comps(), true);
        assert_eq!(a.code, b.code);
        let re = a.code.split('-').collect::<Vec<_>>();
        assert_eq!(re.len(), 6);
        assert_eq!(re[0], "TK");
        assert!(re[1..].iter().all(|g| g.len() == 4 && g.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_lowercase())));
        assert!(!a.low_entropy);
    }

    #[test]
    fn code_ignores_non_core_changes_but_parts_reflect_them() {
        let a = DeviceIdentity::from_components(&comps(), true);
        let mut c2 = comps();
        c2.disk = Some("ffffeeee".into());
        c2.cpu = Some("0102030405060708".into());
        let b = DeviceIdentity::from_components(&c2, true);
        assert_eq!(a.code, b.code, "disk/cpu swap must not change the device ID");
        let same = a.parts.iter().zip(&b.parts).filter(|(x, y)| x == y).count();
        assert_eq!(same, 3, "three components still match after a disk+cpu change");
    }

    #[test]
    fn placeholders_and_blanks_are_not_components() {
        let c = RawComponents { machine_guid: Some("guid-7f3a".into()), smbios_uuid: Some("00000000-0000-0000-0000-000000000000".into()), board: Some("To be filled by O.E.M.".into()), cpu: Some("".into()), disk: None };
        let d = DeviceIdentity::from_components(&c, false);
        assert_eq!(d.parts.iter().filter(|p| !p.is_empty()).count(), 1);
        assert!(d.low_entropy);
        assert!(!d.native);
    }

    #[test]
    fn request_code_round_trips() {
        let d = DeviceIdentity::from_components(&comps(), true);
        let rc = d.request_code();
        let b = rc.strip_prefix("TKR1.").unwrap();
        let j: serde_json::Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(b).unwrap()).unwrap();
        assert_eq!(j["code"], d.code);
        assert_eq!(j["parts"].as_array().unwrap().len(), 5);
    }

    #[test]
    fn normalisation_is_consistent_and_rejects_non_identifiers() {
        assert_eq!(normalize("  {ABCD-1234}  ").as_deref(), Some("abcd-1234"));
        assert_eq!(normalize("ABCD   1234"), normalize("abcd 1234"));
        for bad in ["", "   ", "To Be Filled By O.E.M.", "Default string", "00000000-0000-0000-0000-000000000000", "FFFFFFFF-FFFF", "1111111", "123456789", "None"] {
            assert!(normalize(bad).is_none(), "{bad:?} must not be an identifier");
        }
    }

    #[test]
    fn board_without_a_real_serial_is_not_a_component() {
        let mut c = comps();
        c.board = Some("PRO B450|To be filled by O.E.M.".into());
        assert_eq!(DeviceIdentity::from_components(&c, true).parts[2], "");
        c.board = Some("PRO B450|".into());
        assert_eq!(DeviceIdentity::from_components(&c, true).parts[2], "");
        c.board = Some("PRO B450|SN123456".into());
        assert!(!DeviceIdentity::from_components(&c, true).parts[2].is_empty());
    }

    #[test]
    fn missing_components_degrade_gracefully() {
        let id = DeviceIdentity::from_components(&RawComponents::default(), false);
        assert!(id.low_entropy && id.parts.iter().all(|p| p.is_empty()));
        assert!(id.code.starts_with("TK-"));
    }
}
