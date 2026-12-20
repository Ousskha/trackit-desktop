//! Trackit licensing core (shared by Trackit Client and, in a later phase, Trackit Master).
//!
//! SECURITY BOUNDARY: this crate only ever *verifies*. It has no signing code and no private
//! key material, so it is safe to link into the customer application. Signing lives in Master.

pub mod core;
pub mod hw;
pub mod service;
pub mod vault;

pub use crate::core::{
    check_license, parse_license_text, verify_signed, CheckInput, LicenseCheck, LicensePayload, LicenseState, SignedDoc,
    FEATURES,
};
pub use crate::hw::DeviceIdentity;
pub use crate::service::{BuildKind, LicenseService, Status};
