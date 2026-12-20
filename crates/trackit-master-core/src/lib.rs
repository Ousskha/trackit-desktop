//! Trackit Master core — the ONLY place the owner's Ed25519 private key lives.
//!
//! Key custody
//!  * generated locally (OS CSPRNG) on first run, never in CI or a sandbox;
//!  * at rest: Argon2id(owner password) → AES-256-GCM, then the whole file sealed again with Windows DPAPI;
//!  * in memory only while unlocked (zeroized on lock / auto-lock);
//!  * leaves the process ONLY inside a backup, encrypted under a separate backup password.
//! This crate has no Tauri or UI dependency and is never linked into Trackit Client.

pub mod crypto;
pub mod error;
mod master;
pub mod model;

pub use error::{MasterError, Res};
pub use master::{parse_request_code, Master};
pub use model::*;
