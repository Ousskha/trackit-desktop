//! Password hashing + authenticated encryption primitives. Nothing here logs or returns secrets in errors.
use crate::error::{err, Res};
use aes_gcm::{aead::Aead, aead::KeyInit, Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct KdfParams {
    pub m_kib: u32,
    pub t: u32,
    pub p: u32,
}
/// Production: Argon2id, 64 MiB, 3 passes.
pub const KDF_PROD: KdfParams = KdfParams { m_kib: 65_536, t: 3, p: 1 };
/// Tests only (fast). Files record their own params, so both interoperate.
pub const KDF_TEST: KdfParams = KdfParams { m_kib: 256, t: 1, p: 1 };

pub fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::getrandom(&mut b).expect("OS randomness unavailable");
    b
}

pub fn derive(password: &str, salt: &[u8], k: &KdfParams) -> Res<Zeroizing<[u8; 32]>> {
    let params = Params::new(k.m_kib, k.t, k.p, Some(32)).map_err(|e| crate::error::MasterError::new("kdf", e.to_string()))?;
    let mut out = Zeroizing::new([0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, &mut *out)
        .map_err(|e| crate::error::MasterError::new("kdf", e.to_string()))?;
    Ok(out)
}

pub fn seal(key: &[u8; 32], aad: &[u8], plain: &[u8]) -> Res<([u8; 12], Vec<u8>)> {
    let nonce = random::<12>();
    let c = Aes256Gcm::new_from_slice(key).map_err(|e| crate::error::MasterError::new("crypto", e.to_string()))?;
    let ct = c
        .encrypt(Nonce::from_slice(&nonce), aes_gcm::aead::Payload { msg: plain, aad })
        .map_err(|_| crate::error::MasterError::new("crypto", "encrypt failed"))?;
    Ok((nonce, ct))
}

pub fn open(key: &[u8; 32], aad: &[u8], nonce: &[u8], ct: &[u8]) -> Res<Zeroizing<Vec<u8>>> {
    if nonce.len() != 12 {
        return err("data", "bad nonce");
    }
    let c = Aes256Gcm::new_from_slice(key).map_err(|e| crate::error::MasterError::new("crypto", e.to_string()))?;
    c.decrypt(Nonce::from_slice(nonce), aes_gcm::aead::Payload { msg: ct, aad })
        .map(Zeroizing::new)
        .map_err(|_| crate::error::MasterError::new("wrong_password", "authentication failed"))
}

/// Owner/backup password policy: ≥ 12 chars, at least 3 of {lower, upper, digit, symbol}, not a single repeated character.
pub fn check_password_strength(p: &str) -> Res<()> {
    if p.chars().count() < 12 {
        return err("weak_password", "at least 12 characters");
    }
    let classes = [p.chars().any(|c| c.is_lowercase()), p.chars().any(|c| c.is_uppercase()), p.chars().any(|c| c.is_ascii_digit()), p.chars().any(|c| !c.is_alphanumeric())]
        .iter()
        .filter(|b| **b)
        .count();
    let first = p.chars().next().unwrap();
    if classes < 3 || p.chars().all(|c| c == first) {
        return err("weak_password", "use at least 3 of: lowercase, uppercase, digits, symbols");
    }
    Ok(())
}
