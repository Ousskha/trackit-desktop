use serde::Serialize;
use std::fmt;

/// Stable machine-readable `code` (translated by the UI) + human `detail` (English, for logs).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MasterError {
    pub code: &'static str,
    pub detail: String,
}
impl MasterError {
    pub fn new(code: &'static str, detail: impl Into<String>) -> Self {
        Self { code, detail: detail.into() }
    }
}
impl fmt::Display for MasterError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.detail)
    }
}
impl std::error::Error for MasterError {}
pub type Res<T> = Result<T, MasterError>;
pub fn err<T>(code: &'static str, detail: impl Into<String>) -> Res<T> {
    Err(MasterError::new(code, detail))
}
impl From<std::io::Error> for MasterError {
    fn from(e: std::io::Error) -> Self {
        MasterError::new("io", e.to_string())
    }
}
impl From<serde_json::Error> for MasterError {
    fn from(e: serde_json::Error) -> Self {
        MasterError::new("data", e.to_string())
    }
}
