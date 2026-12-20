//! Local license vault.
//!
//! Windows: the data is sealed with DPAPI (CryptProtectData, current-user scope) using
//! *entropy derived from the device identity*, so a copied vault file is useless on another PC or
//! user account. The file lives under %LOCALAPPDATA%\Trackit.
//!
//! Non-Windows (development/CI only): AES-256-GCM with a key derived from the same entropy. That
//! protects nothing against a local attacker and is flagged by `kind()`; it exists so the logic can
//! be tested on Linux.

use aes_gcm::{aead::{Aead, KeyInit}, Aes256Gcm, Nonce};
use sha2::{Digest, Sha256};
use std::io;
use std::path::PathBuf;

pub trait Protector: Send + Sync {
    fn protect(&self, plain: &[u8], entropy: &[u8]) -> io::Result<Vec<u8>>;
    fn unprotect(&self, sealed: &[u8], entropy: &[u8]) -> io::Result<Vec<u8>>;
    fn kind(&self) -> &'static str;
}

fn err<E: std::fmt::Display>(e: E) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, e.to_string())
}

/// AES-GCM protector (tests and non-Windows development).
pub struct AesProtector;
impl Protector for AesProtector {
    fn protect(&self, plain: &[u8], entropy: &[u8]) -> io::Result<Vec<u8>> {
        let key = Sha256::digest([b"trackit-vault-dev:".as_slice(), entropy].concat());
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(err)?;
        let mut nonce = [0u8; 12];
        // nonce from a hash of plaintext+entropy is deterministic but unique per content; fine for a dev store
        nonce.copy_from_slice(&Sha256::digest([plain, entropy].concat())[..12]);
        let ct = cipher.encrypt(Nonce::from_slice(&nonce), plain).map_err(err)?;
        Ok([nonce.as_slice(), &ct].concat())
    }
    fn unprotect(&self, sealed: &[u8], entropy: &[u8]) -> io::Result<Vec<u8>> {
        if sealed.len() < 13 {
            return Err(err("vault too short"));
        }
        let key = Sha256::digest([b"trackit-vault-dev:".as_slice(), entropy].concat());
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(err)?;
        cipher.decrypt(Nonce::from_slice(&sealed[..12]), &sealed[12..]).map_err(err)
    }
    fn kind(&self) -> &'static str {
        "aes-dev (not secure against a local attacker)"
    }
}

#[cfg(windows)]
pub struct DpapiProtector;

#[cfg(windows)]
impl Protector for DpapiProtector {
    fn protect(&self, plain: &[u8], entropy: &[u8]) -> io::Result<Vec<u8>> {
        use windows_sys::Win32::Foundation::LocalFree;
        use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
        unsafe {
            let input = CRYPT_INTEGER_BLOB { cbData: plain.len() as u32, pbData: plain.as_ptr() as *mut u8 };
            let ent = CRYPT_INTEGER_BLOB { cbData: entropy.len() as u32, pbData: entropy.as_ptr() as *mut u8 };
            let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
            let ok = CryptProtectData(&input, std::ptr::null(), &ent, std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out);
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            LocalFree(out.pbData as *mut _);
            Ok(v)
        }
    }
    fn unprotect(&self, sealed: &[u8], entropy: &[u8]) -> io::Result<Vec<u8>> {
        use windows_sys::Win32::Foundation::LocalFree;
        use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
        unsafe {
            let input = CRYPT_INTEGER_BLOB { cbData: sealed.len() as u32, pbData: sealed.as_ptr() as *mut u8 };
            let ent = CRYPT_INTEGER_BLOB { cbData: entropy.len() as u32, pbData: entropy.as_ptr() as *mut u8 };
            let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
            let ok = CryptUnprotectData(&input, std::ptr::null_mut(), &ent, std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out);
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            LocalFree(out.pbData as *mut _);
            Ok(v)
        }
    }
    fn kind(&self) -> &'static str {
        "windows-dpapi"
    }
}

/// The protector used by the real application on this platform.
pub fn default_protector() -> Box<dyn Protector> {
    #[cfg(windows)]
    {
        Box::new(DpapiProtector)
    }
    #[cfg(not(windows))]
    {
        Box::new(AesProtector)
    }
}

/// Default vault directory: %LOCALAPPDATA%\Trackit (Windows) or ~/.local/share/trackit (dev).
pub fn default_dir() -> PathBuf {
    #[cfg(windows)]
    {
        let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
        base.join("Trackit")
    }
    #[cfg(not(windows))]
    {
        let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
        home.join(".local").join("share").join("trackit")
    }
}

pub struct Vault {
    path: PathBuf,
    protector: Box<dyn Protector>,
    entropy: Vec<u8>,
}

impl Vault {
    /// `entropy` must be derived from the device identity so the file cannot be moved to another PC.
    pub fn new(dir: PathBuf, protector: Box<dyn Protector>, entropy: Vec<u8>) -> Self {
        Self { path: dir.join("license.vault"), protector, entropy }
    }
    pub fn kind(&self) -> &'static str {
        self.protector.kind()
    }
    /// Returns `None` when absent. A vault that cannot be decrypted (tampered / other machine) is also `None`.
    pub fn load(&self) -> Option<Vec<u8>> {
        let sealed = std::fs::read(&self.path).ok()?;
        self.protector.unprotect(&sealed, &self.entropy).ok()
    }
    pub fn store(&self, plain: &[u8]) -> io::Result<()> {
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let sealed = self.protector.protect(plain, &self.entropy)?;
        let tmp = self.path.with_extension("tmp");
        std::fs::write(&tmp, sealed)?;
        std::fs::rename(&tmp, &self.path)
    }
    pub fn clear(&self) -> io::Result<()> {
        match std::fs::remove_file(&self.path) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
}
