//! Trackit Master desktop shell. Every command is a thin wrapper around `trackit-master-core`.
//! The private key never crosses this boundary: no command returns it, and the web view has no file-system access.

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use trackit_master_core::crypto::KDF_PROD;
use trackit_master_core::*;
use trackit_license::vault::default_protector;

struct App(Mutex<Master>);
type R<T> = Result<T, MasterError>;

fn data_dir() -> PathBuf {
    // Test hook, compiled out of release builds.
    #[cfg(debug_assertions)]
    if let Some(d) = std::env::var_os("TRACKIT_MASTER_DIR") {
        return PathBuf::from(d);
    }
    #[cfg(windows)]
    {
        std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join("TrackitMaster")
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join(".local/share/trackit-master")
    }
}

fn m<'a>(s: &'a State<'_, App>) -> std::sync::MutexGuard<'a, Master> {
    s.0.lock().unwrap_or_else(|e| e.into_inner())
}
fn io(e: std::io::Error) -> MasterError {
    MasterError::new("io", e.to_string())
}

/* ---------- state & auth ---------- */
#[tauri::command]
fn app_state(s: State<'_, App>) -> AppState {
    m(&s).state()
}
#[tauri::command]
fn setup_generate(password: String, s: State<'_, App>) -> R<String> {
    m(&s).generate(&password)
}
#[tauri::command]
fn unlock(password: String, s: State<'_, App>) -> R<()> {
    m(&s).unlock(&password)
}
#[tauri::command]
fn lock(s: State<'_, App>) {
    m(&s).lock()
}
#[tauri::command]
fn change_password(old: String, new: String, s: State<'_, App>) -> R<()> {
    m(&s).change_password(&old, &new)
}

/* ---------- data ---------- */
#[tauri::command]
fn dashboard(s: State<'_, App>) -> R<Dashboard> {
    m(&s).dashboard()
}
#[tauri::command]
fn customers(s: State<'_, App>) -> R<Vec<Customer>> {
    m(&s).customers()
}
#[tauri::command]
fn customer_add(name: String, phone: String, email: String, notes: String, s: State<'_, App>) -> R<Customer> {
    m(&s).add_customer(&name, &phone, &email, &notes)
}
#[tauri::command]
fn customer_update(id: String, name: String, phone: String, email: String, notes: String, s: State<'_, App>) -> R<Customer> {
    m(&s).update_customer(&id, &name, &phone, &email, &notes)
}
#[tauri::command]
fn customer_delete(id: String, s: State<'_, App>) -> R<()> {
    m(&s).delete_customer(&id)
}
#[tauri::command]
fn licenses(status: Option<String>, q: Option<String>, s: State<'_, App>) -> R<Vec<LicenseRow>> {
    m(&s).licenses(status.as_deref(), q.as_deref())
}
#[tauri::command]
fn license_issue(req: IssueRequest, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).issue(req)
}
#[tauri::command]
fn license_get(id: String, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).license_out(&id)
}
#[tauri::command]
fn license_renew(id: String, duration: String, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).renew(&id, &duration)
}
#[tauri::command]
fn license_suspend(id: String, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).suspend(&id)
}
#[tauri::command]
fn license_resume(id: String, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).resume(&id)
}
#[tauri::command]
fn license_revoke(id: String, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).revoke(&id)
}
#[tauri::command]
fn license_features(id: String, features: Vec<String>, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).set_features(&id, features)
}
#[tauri::command]
fn license_max_devices(id: String, max: u32, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).set_max_devices(&id, max)
}
#[tauri::command]
fn license_transfer(id: String, old: String, new: String, parts: Option<Vec<String>>, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).transfer(&id, &old, &new, parts)
}
#[tauri::command]
fn license_add_device(id: String, code: String, parts: Option<Vec<String>>, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).add_device(&id, &code, parts)
}
#[tauri::command]
fn license_remove_device(id: String, code: String, s: State<'_, App>) -> R<LicenseOut> {
    m(&s).remove_device(&id, &code)
}
#[tauri::command]
fn devices(s: State<'_, App>) -> R<Vec<DeviceRow>> {
    m(&s).devices()
}
#[tauri::command]
fn request_code(text: String) -> R<RequestCode> {
    parse_request_code(&text)
}
#[tauri::command]
fn feed_build(s: State<'_, App>) -> R<trackit_license::SignedDoc> {
    m(&s).build_feed()
}
#[tauri::command]
fn audit_list(limit: usize, s: State<'_, App>) -> R<Vec<AuditEntry>> {
    m(&s).audit_list(limit.min(5000))
}
#[tauri::command]
fn audit_verify(s: State<'_, App>) -> R<AuditVerdict> {
    m(&s).audit_verify()
}
#[tauri::command]
fn settings(s: State<'_, App>) -> R<Settings> {
    m(&s).settings()
}
#[tauri::command]
fn settings_set(default_feed_url: String, auto_lock_minutes: u32, s: State<'_, App>) -> R<Settings> {
    m(&s).set_settings(&default_feed_url, auto_lock_minutes)
}

/* ---------- files (dialogs + I/O stay in Rust) ---------- */
/// Returns the chosen path, or None when cancelled. In debug E2E runs (`TRACKIT_E2E_OUT`) returns a fixed path instead of a dialog.
fn pick(app: &AppHandle, save: bool, name: &str, ext: &str) -> Option<String> {
    #[cfg(debug_assertions)]
    if save {
        if let Some(d) = std::env::var_os("TRACKIT_E2E_OUT") {
            return Some(PathBuf::from(d).join(name).to_string_lossy().into_owned());
        }
    } else if let Some(f) = std::env::var_os("TRACKIT_E2E_IN") {
        return Some(PathBuf::from(f).to_string_lossy().into_owned());
    }
    let dlg = app.dialog().file().add_filter(ext, &[ext]).set_file_name(name);
    let p = if save { dlg.blocking_save_file() } else { dlg.blocking_pick_file() };
    p.and_then(|f| f.into_path().ok()).map(|p| p.to_string_lossy().into_owned())
}
#[tauri::command]
async fn choose_save_path(app: AppHandle, name: String, ext: String) -> Option<String> {
    pick(&app, true, &name, &ext)
}
#[tauri::command]
async fn choose_open_path(app: AppHandle, ext: String) -> Option<String> {
    pick(&app, false, "", &ext)
}
#[tauri::command]
fn save_license_file(id: String, path: String, compact: bool, s: State<'_, App>) -> R<()> {
    let out = m(&s).license_out(&id)?;
    let text = if compact { out.compact } else { serde_json::to_string_pretty(&out.doc)? };
    std::fs::write(path, text).map_err(io)
}
#[tauri::command]
fn save_feed_file(path: String, s: State<'_, App>) -> R<usize> {
    let doc = m(&s).export_feed()?;
    std::fs::write(path, serde_json::to_string_pretty(&doc)?).map_err(io)?;
    let n = serde_json::from_str::<serde_json::Value>(&doc.payload).ok().and_then(|v| v["entries"].as_object().map(|o| o.len())).unwrap_or(0);
    Ok(n)
}
#[tauri::command]
fn backup_save(path: String, owner_password: String, backup_password: String, s: State<'_, App>) -> R<()> {
    let bytes = m(&s).export_backup(&owner_password, &backup_password)?;
    std::fs::write(path, bytes).map_err(io)
}
#[tauri::command]
fn backup_verify(path: String, backup_password: String, s: State<'_, App>) -> R<BackupInfo> {
    let bytes = std::fs::read(path).map_err(io)?;
    m(&s).verify_backup(&bytes, &backup_password)
}
#[tauri::command]
fn backup_restore(path: String, backup_password: String, new_owner_password: String, s: State<'_, App>) -> R<String> {
    let bytes = std::fs::read(path).map_err(io)?;
    m(&s).restore_backup(&bytes, &backup_password, &new_owner_password)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let master = Master::new(data_dir(), default_protector(), KDF_PROD);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(App(Mutex::new(master)))
        .invoke_handler(tauri::generate_handler![
            app_state, setup_generate, unlock, lock, change_password, dashboard, customers, customer_add, customer_update, customer_delete, licenses,
            license_issue, license_get, license_renew, license_suspend, license_resume, license_revoke, license_features, license_max_devices,
            license_transfer, license_add_device, license_remove_device, devices, request_code, feed_build, audit_list, audit_verify, settings, settings_set,
            choose_save_path, choose_open_path, save_license_file, save_feed_file, backup_save, backup_verify, backup_restore
        ])
        .run(tauri::generate_context!())
        .expect("error while running Trackit Master");
}
