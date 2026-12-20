import { invoke } from "@tauri-apps/api/core";

export type Effective = "active" | "expiring" | "expired" | "suspended" | "revoked";
export interface AppState { initialized: boolean; unlocked: boolean; publicKey: string | null; protector: string; lockedOutUntil: number | null; autoLockMinutes: number }
export interface Customer { id: string; name: string; phone: string; email: string; notes: string; createdAt: number }
export interface Hist { ts: number; action: string; seq: number; detail: string }
export interface License {
  licenseId: string; customerId: string; customerName: string; status: string; seq: number; issuedAt: number; expiresAt: number | null; duration: string;
  devices: string[]; maxDevices: number; features: string[]; feedUrl: string; onlineCheckDays: number | null; graceDays: number; hw?: Record<string, string[]>; history: Hist[]; effective: Effective;
}
export interface LicenseOut { license: License; doc: { trackit: 1; payload: string; sig: string }; compact: string }
export interface DeviceRow { code: string; licenseId: string; customerId: string; customerName: string; effective: Effective; expiresAt: number | null; hardwareBound: boolean; lastEvent: string; lastEventAt: number }
export interface AuditEntry { n: number; ts: number; action: string; data: Record<string, unknown> }
export interface Dashboard { customers: number; licenses: number; active: number; expiring: number; expired: number; suspended: number; revoked: number; devices: number; expiringSoon: License[]; recent: AuditEntry[]; lastBackupAt: number | null; lastFeedExportAt: number | null }
export interface Settings { defaultFeedUrl: string; autoLockMinutes: number; lastBackupAt: number | null; lastFeedExportAt: number | null }
export interface BackupInfo { publicKey: string; createdAt: number; customers: number; licenses: number; matchesCurrentKey: boolean | null }
export interface IssueRequest { customerId: string; duration: string; devices: string[]; maxDevices: number; features: string[]; feedUrl: string; onlineCheckDays: number | null; graceDays: number; hw?: Record<string, string[]> | null }
export interface MasterErr { code: string; detail: string }

export const FEATURES = ["sales", "purchases", "stock", "catalog", "customers", "suppliers", "debts", "expenses", "profits", "reports", "users", "backup"] as const;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    const err: MasterErr = typeof e === "object" && e && "code" in e ? (e as MasterErr) : { code: "unknown", detail: String(e) };
    if (err.code === "locked") window.dispatchEvent(new Event("tm-locked"));
    throw err;
  }
}

export const api = {
  state: () => call<AppState>("app_state"),
  setup: (password: string) => call<string>("setup_generate", { password }),
  unlock: (password: string) => call<void>("unlock", { password }),
  lock: () => call<void>("lock"),
  changePassword: (old: string, nw: string) => call<void>("change_password", { old, new: nw }),
  dashboard: () => call<Dashboard>("dashboard"),
  customers: () => call<Customer[]>("customers"),
  customerAdd: (c: Omit<Customer, "id" | "createdAt">) => call<Customer>("customer_add", { ...c }),
  customerUpdate: (c: Omit<Customer, "createdAt">) => call<Customer>("customer_update", { ...c }),
  customerDelete: (id: string) => call<void>("customer_delete", { id }),
  licenses: (status?: string, q?: string) => call<License[]>("licenses", { status: status || null, q: q || null }),
  issue: (req: IssueRequest) => call<LicenseOut>("license_issue", { req }),
  licenseGet: (id: string) => call<LicenseOut>("license_get", { id }),
  renew: (id: string, duration: string) => call<LicenseOut>("license_renew", { id, duration }),
  suspend: (id: string) => call<LicenseOut>("license_suspend", { id }),
  resume: (id: string) => call<LicenseOut>("license_resume", { id }),
  revoke: (id: string) => call<LicenseOut>("license_revoke", { id }),
  setFeatures: (id: string, features: string[]) => call<LicenseOut>("license_features", { id, features }),
  setMaxDevices: (id: string, max: number) => call<LicenseOut>("license_max_devices", { id, max }),
  transfer: (id: string, old: string, nw: string, parts: string[] | null) => call<LicenseOut>("license_transfer", { id, old, new: nw, parts }),
  addDevice: (id: string, code: string, parts: string[] | null) => call<LicenseOut>("license_add_device", { id, code, parts }),
  removeDevice: (id: string, code: string) => call<LicenseOut>("license_remove_device", { id, code }),
  devices: () => call<DeviceRow[]>("devices"),
  requestCode: (text: string) => call<{ code: string; parts: string[] }>("request_code", { text }),
  feedBuild: () => call<{ payload: string; sig: string }>("feed_build"),
  auditList: (limit = 500) => call<AuditEntry[]>("audit_list", { limit }),
  auditVerify: () => call<{ ok: boolean; entries: number; badAt: number | null }>("audit_verify"),
  settings: () => call<Settings>("settings"),
  settingsSet: (defaultFeedUrl: string, autoLockMinutes: number) => call<Settings>("settings_set", { defaultFeedUrl, autoLockMinutes }),
  savePath: (name: string, ext: string) => call<string | null>("choose_save_path", { name, ext }),
  openPath: (ext: string) => call<string | null>("choose_open_path", { ext }),
  saveLicense: (id: string, path: string, compact: boolean) => call<void>("save_license_file", { id, path, compact }),
  saveFeed: (path: string) => call<number>("save_feed_file", { path }),
  backupSave: (path: string, ownerPassword: string, backupPassword: string) => call<void>("backup_save", { path, ownerPassword, backupPassword }),
  backupVerify: (path: string, backupPassword: string) => call<BackupInfo>("backup_verify", { path, backupPassword }),
  backupRestore: (path: string, backupPassword: string, newOwnerPassword: string) => call<string>("backup_restore", { path, backupPassword, newOwnerPassword }),
};
