/**
 * Secure PIN hashing and verification using the Web Crypto API (PBKDF2).
 *
 * PINs are never stored as plaintext. Instead, a derived hash is stored as a
 * JSON string in the user record's `pin` field. Legacy plaintext credentials
 * are detected by `isLegacyPlaintext()` and migrated to hashed format on the
 * next successful login or backup export.
 *
 * The hash format includes an algorithm identifier (`alg`) and iteration count
 * (`iter`) so the hashing scheme can be upgraded in the future without
 * breaking verification of existing credentials.
 */

const PBKDF2_ITERATIONS = 100_000;
const ALGORITHM = "pbkdf2-sha256";
const HASH_BITS = 256;
const SALT_BYTES = 16;

export interface HashedCredential {
  alg: string;
  salt: string; // base64
  hash: string; // base64
  iter: number;
}

/**
 * Hash a PIN using PBKDF2 with SHA-256 and a fresh random salt.
 * Returns a JSON string that should be stored in the user's `pin` field.
 */
export async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    HASH_BITS,
  );
  const cred: HashedCredential = {
    alg: ALGORITHM,
    salt: toBase64(salt),
    hash: toBase64(new Uint8Array(derivedBits)),
    iter: PBKDF2_ITERATIONS,
  };
  return JSON.stringify(cred);
}

/**
 * Verify a PIN against a stored credential string.
 * Accepts both hashed credentials (JSON) and legacy plaintext PINs.
 */
export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const cred = tryParseHashed(stored);
  if (cred) return verifyHashedPin(pin, cred);
  // Legacy plaintext comparison (migration path)
  return constantTimeEqual(pin, stored);
}

/**
 * Returns true if the stored string is a hashed credential (not plaintext).
 */
export function isHashed(stored: string): boolean {
  return tryParseHashed(stored) !== null;
}

/**
 * Returns true if the stored string is legacy plaintext (not hashed).
 */
export function isLegacyPlaintext(stored: string | undefined | null): boolean {
  if (!stored) return false;
  return !isHashed(stored);
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function tryParseHashed(stored: string): HashedCredential | null {
  if (!stored || stored[0] !== "{") return null;
  try {
    const parsed = JSON.parse(stored);
    if (parsed.alg && parsed.salt && parsed.hash) return parsed as HashedCredential;
  } catch {
    // not JSON — treat as plaintext
  }
  return null;
}

async function verifyHashedPin(pin: string, cred: HashedCredential): Promise<boolean> {
  const salt = fromBase64(cred.salt);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: Uint8Array.from(salt).buffer, iterations: cred.iter || PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    HASH_BITS,
  );
  const computedHash = toBase64(new Uint8Array(derivedBits));
  return constantTimeEqual(computedHash, cred.hash);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(str: string): Uint8Array {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Constant-time string comparison to prevent timing attacks. */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
