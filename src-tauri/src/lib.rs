//! Trackit Client desktop shell.
//!
//! Business logic is the existing React app. Rust provides native services: save dialogs, file
//! writes, external links, and — since Phase 3A — the native license engine (Ed25519 verification,
//! Windows device identity, DPAPI vault). NOTHING here can sign licenses: the private key exists
//! only in Trackit Master, and this crate links only the verify-only `trackit-license` library.

use serde::Serialize;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, State};
use trackit_license::service::{BuildKind, ImportError, LicenseService, Status};
use trackit_license::vault::{default_dir, default_protector, Vault};
use trackit_license::{hw, parse_license_text};

/// Baked in by build.rs — cannot be changed at runtime.
const BUILD_KIND: &str = env!("TRACKIT_BUILD_KIND_BAKED");
const PUBLIC_KEY: &str = env!("TRACKIT_PUBKEY_BAKED");

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn kind() -> BuildKind {
    if BUILD_KIND == "release" {
        BuildKind::Release
    } else {
        BuildKind::UnlicensedTest
    }
}

#[tauri::command]
fn license_status(svc: State<'_, LicenseService>) -> Status {
    svc.status(now_ms())
}

#[derive(Serialize)]
struct ImportReply {
    ok: bool,
    /// license state name, or `unreadable` / `older` / `storage`
    reason: Option<String>,
    status: Status,
}

#[tauri::command]
fn license_import(text: String, svc: State<'_, LicenseService>) -> ImportReply {
    let now = now_ms();
    let reason = match svc.import_text(&text, now) {
        Ok(_) => None,
        Err(ImportError::Unreadable) => Some("unreadable".to_string()),
        Err(ImportError::Older) => Some("older".to_string()),
        Err(ImportError::Storage) => Some("storage".to_string()),
        Err(ImportError::Rejected(s)) => Some(s.as_str().to_string()),
    };
    ImportReply { ok: reason.is_none(), reason, status: svc.status(now) }
}

#[tauri::command]
fn license_remove(svc: State<'_, LicenseService>) -> Status {
    svc.remove();
    svc.status(now_ms())
}

/// Optional online check: downloads the signed status feed named by the license and applies it only
/// if its Ed25519 signature verifies. Result: ok | none | offline | invalid | stale | storage.
#[tauri::command]
async fn license_refresh_feed(app: tauri::AppHandle) -> String {
    let url = {
        let svc = app.state::<LicenseService>();
        svc.feed_url(now_ms())
    };
    let Some(url) = url else { return "none".into() };
    if !url.starts_with("https://") {
        return "invalid".into();
    }
    let body = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let agent = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(12)).build();
        let resp = agent.get(&url).call().map_err(|_| "offline".to_string())?;
        let mut s = String::new();
        use std::io::Read;
        resp.into_reader().take(1_000_000).read_to_string(&mut s).map_err(|_| "offline".to_string())?;
        Ok(s)
    })
    .await;
    let Ok(Ok(body)) = body else { return "offline".into() };
    let Some(doc) = parse_license_text(&body).or_else(|| serde_json::from_str(&body).ok()) else { return "invalid".into() };
    let svc = app.state::<LicenseService>();
    match svc.apply_feed(doc, now_ms()) {
        Ok(()) => "ok".into(),
        Err(e) => e.into(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let device = hw::collect();
    // The vault key material is tied to this device's identity (see trackit-license::vault).
    let entropy = format!("trackit-client-vault:v1:{}", device.code).into_bytes();
    let vault = Vault::new(default_dir(), default_protector(), entropy);
    let service = LicenseService::new(vault, device, PUBLIC_KEY, kind());

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        // The webview may only ever show the app itself. Any other address (a stray link,
        // a redirect) is refused instead of replacing the UI with a browser-like page.
        .plugin(
            tauri::plugin::Builder::<tauri::Wry, ()>::new("trackit-nav-guard")
                .on_navigation(|_webview, url| {
                    let host = url.host_str().unwrap_or("");
                    matches!(url.scheme(), "tauri" | "about" | "blob" | "data")
                        || host == "tauri.localhost"
                        || host == "localhost"
                        || host == "127.0.0.1"
                })
                .build(),
        )
        .manage(service)
        .invoke_handler(tauri::generate_handler![license_status, license_import, license_remove, license_refresh_feed])
        .setup(|app| {
            if BUILD_KIND != "release" {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_title("Trackit — UNLICENSED-TEST BUILD (not for customers)");
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Trackit");
}
