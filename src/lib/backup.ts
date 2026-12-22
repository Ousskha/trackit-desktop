import { db, ensureSettings } from "./db";
import { isLegacyPlaintext, hashPin } from "./auth-security";
import { setRestoreMode } from "./restore-mode";
import { setRestorePhase } from "@/components/RestoreOverlay";
import { saveFile } from "./platform";

const TABLES = [
  "products",
  "categories",
  "purchases",
  "sales",
  "customers",
  "suppliers",
  "payments",
  "users",
  "settings",
  "activity",
] as const;

/**
 * Tables added to the backup later. They are optional on restore: a backup that
 * does not contain them (older files) leaves the existing rows untouched, so
 * restoring an old file never wipes expenses / loans / stock history.
 */
const OPTIONAL_TABLES = ["expenses", "loans", "loanRepayments", "movements", "stockDocs"] as const;

/** Current backup format version. Increment when the format changes. */
export const BACKUP_VERSION = 7;

/**
 * Validate a parsed backup payload BEFORE touching the database.
 * Returns the validated data object, or throws with a clear error message.
 * Never modifies the existing database — if this throws, the DB is untouched.
 */
function validateBackupData(payload: any): Record<string, any[]> {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid file: incorrect structure");
  }
  if (payload.app !== "Trackit" && payload.app !== "VendoFlow") {
    throw new Error("Invalid file: not a Trackit backup");
  }
  if (typeof payload.version !== "number" || payload.version < 1) {
    throw new Error("Invalid file: unknown version");
  }
  if (payload.version > BACKUP_VERSION) {
    throw new Error("Invalid file: unsupported future version");
  }

  const data = payload.data;
  if (!data || typeof data !== "object") {
    throw new Error("Invalid file: no data");
  }

  // Build validated result — missing tables default to empty arrays
  const result: Record<string, any[]> = {};
  for (const t of TABLES) {
    if (data[t] === undefined) {
      result[t] = [];
      continue;
    }
    if (!Array.isArray(data[t])) {
      throw new Error(`Invalid file: table "${t}" is not an array`);
    }
    result[t] = data[t];
  }

  for (const t of OPTIONAL_TABLES) {
    if (data[t] === undefined) continue;
    if (!Array.isArray(data[t])) throw new Error(`Invalid file: table "${t}" is not an array`);
    result[t] = data[t];
  }

  // Settings must exist with at least one record
  if (!result.settings || result.settings.length === 0) {
    throw new Error("Invalid file: no settings found");
  }
  const s = result.settings[0];
  if (typeof s.companyName !== "string") {
    throw new Error("Invalid file: company settings are corrupt");
  }

  // Users must exist with at least one record
  if (!result.users || result.users.length === 0) {
    throw new Error("Invalid file: no users found");
  }

  // Validate sale records
  for (const sale of result.sales) {
    if (typeof sale.date !== "number" || typeof sale.total !== "number" || typeof sale.paid !== "number") {
      throw new Error("Invalid file: corrupt sale record");
    }
    if (!Array.isArray(sale.items)) {
      throw new Error("Invalid file: corrupt sale items");
    }
  }

  // Validate purchase records
  for (const purchase of result.purchases) {
    if (typeof purchase.date !== "number" || typeof purchase.total !== "number") {
      throw new Error("Invalid file: corrupt purchase record");
    }
  }

  // Validate product records
  for (const product of result.products) {
    if (typeof product.name !== "string") {
      throw new Error("Invalid file: corrupt product record");
    }
    if (typeof product.stock !== "number") {
      throw new Error("Invalid file: corrupt product stock");
    }
  }

  // Validate payment records
  for (const payment of result.payments) {
    if (typeof payment.amount !== "number" || typeof payment.date !== "number") {
      throw new Error("Invalid file: corrupt payment record");
    }
  }

  // Validate user records — name is required; pin is optional but must be a string if present
  for (const user of result.users) {
    if (typeof user.name !== "string") {
      throw new Error("Invalid file: corrupt user record");
    }
    if (user.pin !== undefined && typeof user.pin !== "string") {
      throw new Error("Invalid file: corrupt user credentials");
    }
  }

  return result;
}

let _worker: Worker | null = null;

/**
 * Serialize the backup payload off the main thread using a Web Worker.
 * This prevents JSON.stringify + Blob creation from freezing the UI,
 * even when the payload contains large Base64 images.
 */
function serializeViaWorker(payload: unknown): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      if (!_worker) {
        _worker = new Worker(new URL("./backup-worker.ts", import.meta.url), { type: "module" });
      }
      const worker = _worker;
      const onMessage = (e: MessageEvent) => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        resolve(e.data as Blob);
      };
      const onError = (ev: ErrorEvent) => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        reject(new Error(ev.message || "Backup serialization failed"));
      };
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      worker.postMessage(payload);
    } catch {
      // Worker unavailable (very old environment) — fall back to sync stringify
      const json = JSON.stringify(payload);
      resolve(new Blob([json], { type: "application/json" }));
    }
  });
}

export async function exportBackup(): Promise<Blob> {
  const data: Record<string, any[]> = {};
  for (const t of [...TABLES, ...OPTIONAL_TABLES]) {
    // @ts-ignore
    data[t] = await db.table(t).toArray();
  }
  // Sanitize: ensure no plaintext PINs are ever exported.
  // Legacy plaintext credentials are hashed on-the-fly (DB is not modified).
  if (data.users) {
    data.users = await Promise.all(
      data.users.map(async (u) => {
        if (u.pin && isLegacyPlaintext(u.pin)) {
          return { ...u, pin: await hashPin(u.pin) };
        }
        return u;
      }),
    );
  }
  const payload = {
    app: "Trackit",
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    data,
  };
  // Stringify + Blob creation happen in a Web Worker so the main thread
  // stays responsive (no UI freeze even with large Base64 images).
  const blob = await serializeViaWorker(payload);
  localStorage.setItem("last_backup_at", String(Date.now()));
  return blob;
}

export async function downloadBackup(): Promise<void> {
  const blob = await exportBackup();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 16);
  await saveFile(blob, `trackit-backup-${stamp}.json`);
}

/**
 * Restore a backup file as a fully controlled operation.
 *
 * ARCHITECTURE:
 * 1. Enter global RESTORE MODE — AppLayout unmounts all page components,
 *    tearing down their `useLiveQuery` subscriptions. This prevents the
 *    massive reactive chaos that previously froze the UI.
 * 2. Validate the backup BEFORE touching the database.
 * 3. Clear + re-populate all tables in a single atomic Dexie transaction.
 * 4. Migrate legacy PINs (outside the transaction — uses async PBKDF2).
 * 5. Ensure settings have safe defaults.
 * 6. Show success state, then reload the application.
 *
 * If validation fails, the database is never touched.
 * If the transaction fails, Dexie rolls everything back.
 */
export async function restoreBackup(file: File): Promise<void> {
  // 1. Enter restore mode — unmounts all page components and their live queries
  setRestoreMode(true);
  setRestorePhase("validating");

  // Yield to React so flushSync in RestoreOverlay actually unmounts components
  // before we start touching the database.
  await new Promise((resolve) => setTimeout(resolve, 50));

  try {
    // 2. Parse and validate BEFORE touching the database
    const text = await file.text();
    let payload: any;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error("Invalid file: cannot read file");
    }
    const validated = validateBackupData(payload);

    // 3. Single atomic transaction: if any write fails, everything rolls back
    setRestorePhase("restoring");
    await db.transaction("rw", db.tables, async () => {
      for (const t of [...TABLES, ...OPTIONAL_TABLES]) {
        if ((OPTIONAL_TABLES as readonly string[]).includes(t) && !(t in validated)) continue;
        // @ts-ignore
        await db.table(t).clear();
        if (validated[t] && validated[t].length) {
          // @ts-ignore
          await db.table(t).bulkAdd(validated[t]);
        }
      }

      // Log the restore activity inside the transaction so it's atomic
      const users = await db.users.toArray();
      const user = users.find((u) => u.role === "admin") || users[0];
      await db.activity.add({
        action: "restore",
        details: file.name,
        userId: user?.id,
        userName: user?.name || "unknown",
        date: Date.now(),
      });
    });

    // 4. Migrate any legacy plaintext PINs to hashed format
    setRestorePhase("migrating");
    const restoredUsers = await db.users.toArray();
    for (const u of restoredUsers) {
      if (u.pin && isLegacyPlaintext(u.pin)) {
        const hashed = await hashPin(u.pin);
        await db.users.update(u.id!, { pin: hashed });
      }
    }

    // 5. Ensure settings have all required fields with safe defaults
    setRestorePhase("finalizing");
    await ensureSettings();

    // 6. Show success, then reload
    setRestorePhase("success");
    localStorage.setItem("last_backup_at", String(Date.now()));
    await new Promise((resolve) => setTimeout(resolve, 800));
    window.location.reload();
  } catch (err) {
    setRestorePhase("failed");
    // Exit restore mode so the app becomes usable again
    await new Promise((resolve) => setTimeout(resolve, 1500));
    setRestoreMode(false);
    throw err;
  }
}

export function lastBackupAt(): number | null {
  const v = localStorage.getItem("last_backup_at");
  return v ? Number(v) : null;
}
