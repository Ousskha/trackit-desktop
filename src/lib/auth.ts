import { db, type AppUser } from "./db";
import { ALL_PERMISSIONS, DEFAULT_USER_PERMISSIONS, type PermissionKey } from "./permissions";
import { hashPin, verifyPin, isLegacyPlaintext } from "./auth-security";

const SESSION_KEY = "app_session_user_id";
const REMEMBER_KEY = "app_remember_user_id";

// --- Rate limiting (offline brute-force protection) ---
const FAILED_ATTEMPTS_KEY = "app_login_failed_count";
const LOCKOUT_UNTIL_KEY = "app_login_lockout_until";
const MAX_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000; // 30s, doubles each lockout cycle

export function getLoginLockStatus(): { locked: boolean; remainingMs: number } {
  const until = Number(localStorage.getItem(LOCKOUT_UNTIL_KEY) || 0);
  const now = Date.now();
  if (until > now) return { locked: true, remainingMs: until - now };
  return { locked: false, remainingMs: 0 };
}

function recordFailedAttempt() {
  const count = Number(localStorage.getItem(FAILED_ATTEMPTS_KEY) || 0) + 1;
  localStorage.setItem(FAILED_ATTEMPTS_KEY, String(count));
  if (count >= MAX_ATTEMPTS) {
    const cycles = Math.floor((count - MAX_ATTEMPTS) / MAX_ATTEMPTS);
    const lockoutMs = BASE_LOCKOUT_MS * Math.pow(2, cycles);
    localStorage.setItem(LOCKOUT_UNTIL_KEY, String(Date.now() + lockoutMs));
  }
}

function resetFailedAttempts() {
  localStorage.removeItem(FAILED_ATTEMPTS_KEY);
  localStorage.removeItem(LOCKOUT_UNTIL_KEY);
}

function readSession(): string | null {
  return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(REMEMBER_KEY);
}

/**
 * Strip the `pin` field from a user object before returning it to React state.
 * The PIN (hashed) is only needed inside this module for verification.
 */
function sanitizeUser(u: AppUser | undefined): AppUser | null {
  if (!u) return null;
  const safe = { ...u };
  delete safe.pin;
  return safe;
}

export async function listUsers() {
  const users = await db.users.toArray();
  return users.map((u) => sanitizeUser(u)!).filter((u): u is AppUser => u !== null);
}

export async function createUser(
  name: string,
  pin: string,
  role: "admin" | "user",
  permissions?: PermissionKey[],
  active: boolean = true,
): Promise<AppUser> {
  const perms = role === "admin" ? ALL_PERMISSIONS : permissions ?? DEFAULT_USER_PERMISSIONS;
  const hashedPin = await hashPin(pin);
  const id = await db.users.add({
    name,
    pin: hashedPin,
    role,
    active,
    permissions: perms,
    createdAt: Date.now(),
  });
  return sanitizeUser(await db.users.get(id))!;
}

export async function updateUser(id: number, patch: Partial<AppUser>) {
  const updatePatch = { ...patch };
  if (updatePatch.role === "admin") updatePatch.permissions = ALL_PERMISSIONS;
  // If a new PIN is provided, hash it before storage
  if (updatePatch.pin) {
    updatePatch.pin = await hashPin(updatePatch.pin);
  }
  await db.users.update(id, updatePatch);
  return sanitizeUser(await db.users.get(id));
}

export async function deleteUser(id: number) {
  await db.users.delete(id);
}

export async function login(
  name: string,
  pin: string,
  remember: boolean = false,
): Promise<AppUser | null> {
  // Enforce rate-limit lockout
  if (getLoginLockStatus().locked) return null;

  const u = await db.users.where("name").equalsIgnoreCase(name).first();
  if (!u || !u.pin) {
    recordFailedAttempt();
    return null;
  }
  if (u.active === false) return null;

  const valid = await verifyPin(pin, u.pin);
  if (!valid) {
    recordFailedAttempt();
    return null;
  }

  // Reset failed attempts on successful login
  resetFailedAttempts();

  // Migrate legacy plaintext credential to hashed format on successful login
  if (isLegacyPlaintext(u.pin)) {
    const hashed = await hashPin(pin);
    await db.users.update(u.id!, { pin: hashed });
  }

  sessionStorage.setItem(SESSION_KEY, String(u.id));
  if (remember) localStorage.setItem(REMEMBER_KEY, String(u.id));
  else localStorage.removeItem(REMEMBER_KEY);

  return sanitizeUser(u);
}

export function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(REMEMBER_KEY);
}

export async function currentUser(): Promise<AppUser | null> {
  const id = readSession();
  if (!id) return null;
  const u = await db.users.get(Number(id));
  if (!u || u.active === false) return null;
  return sanitizeUser(u);
}

export async function hasAnyUser(): Promise<boolean> {
  return (await db.users.count()) > 0;
}
