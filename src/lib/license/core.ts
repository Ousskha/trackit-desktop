/**
 * Trackit licensing — pure verification core.
 *
 * No browser or Node APIs are used here, so the very same code runs in the
 * customer app and in the owner's Master tool/tests. Only the PUBLIC key is ever
 * needed to verify. Signing happens exclusively in the owner's Master tool.
 *
 * A signed document is `{ trackit: 1, payload: "<JSON text>", sig: "<base64url>" }`.
 * The signature covers the exact UTF-8 bytes of the `payload` string, so there is
 * no canonicalisation ambiguity: change one character and verification fails.
 */
import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha256";

export const FEATURES = [
  "sales", "purchases", "stock", "catalog", "customers", "suppliers",
  "debts", "expenses", "profits", "reports", "users", "backup",
] as const;
export type Feature = (typeof FEATURES)[number];

export interface LicensePayload {
  /** 1 = device codes only; 2 = adds `hw` (hardware component hashes for tolerant matching). */
  v: 1 | 2;
  product: "trackit";
  licenseId: string;
  customerId: string;
  customerName: string;
  issuedAt: number;
  /** null = permanent */
  expiresAt: number | null;
  /** Authorised device codes (see deviceCodeFromInstallId). */
  devices: string[];
  maxDevices: number;
  features: Feature[];
  /** Bumped on every renew / transfer so newer documents win. */
  seq: number;
  /** Optional signed-status feed (revocation / renewal). */
  feedUrl?: string;
  /** Online check expected every N days (null = never required). */
  onlineCheckDays: number | null;
  /** Extra offline days tolerated after the online check is overdue. */
  graceDays: number;
  /** v2: per authorised device code, its hardware component hashes (slot-ordered, "" = unavailable). */
  hw?: Record<string, string[]>;
}

/** Hardware components that must match for a v2 tolerant device match. Same constant in the Rust core. */
export const HW_MATCH_THRESHOLD = 3;
/** Hardware-rooted slots (smbios_uuid, board): they do not travel with a cloned disk image. */
export const HW_ANCHOR_SLOTS = [1, 2];

export interface FeedEntry {
  status: "active" | "suspended" | "revoked";
  seq: number;
  expiresAt?: number | null;
  devices?: string[];
}
export interface FeedPayload {
  v: 1;
  product: "trackit";
  issuedAt: number;
  entries: Record<string, FeedEntry>;
}

export interface SignedDoc {
  trackit: 1;
  payload: string;
  sig: string;
}

export type LicenseState =
  | "valid"
  | "expiring"
  | "expired"
  | "bad_signature"
  | "malformed"
  | "wrong_device"
  | "revoked"
  | "suspended"
  | "clock_rollback"
  | "online_required"
  | "not_activated";

export interface LicenseCheck {
  state: LicenseState;
  usable: boolean;
  payload?: LicensePayload;
  effectiveExpiresAt?: number | null;
  daysLeft?: number | null;
  features: Feature[];
}

const DAY = 86_400_000;
export const CLOCK_TOLERANCE_MS = 10 * 60_000;

/* ---------- encoding helpers ---------- */
export const hexToBytes = (hex: string) => {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2) throw new Error("bad hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};
export const bytesToHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const b64urlEncode = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const b64urlDecode = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const utf8 = (s: string) => new TextEncoder().encode(s);

/* ---------- device code ---------- */
/** Short, human-friendly code derived from the random install id: TK-XXXX-XXXX-XXXX-XXXX-XXXX */
export function deviceCodeFromInstallId(installId: string): string {
  const h = bytesToHex(sha256(utf8("trackit-device:" + installId))).slice(0, 20).toUpperCase();
  return "TK-" + h.match(/.{4}/g)!.join("-");
}
export const normalizeDeviceCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");

/* ---------- signature ---------- */
export function verifySigned(doc: unknown, publicKeyHex: string): { ok: true; payload: unknown } | { ok: false; reason: "malformed" | "bad_signature" } {
  try {
    const d = doc as SignedDoc;
    if (!d || d.trackit !== 1 || typeof d.payload !== "string" || typeof d.sig !== "string") return { ok: false, reason: "malformed" };
    const ok = ed25519.verify(b64urlDecode(d.sig), utf8(d.payload), hexToBytes(publicKeyHex));
    if (!ok) return { ok: false, reason: "bad_signature" };
    return { ok: true, payload: JSON.parse(d.payload) };
  } catch {
    return { ok: false, reason: "bad_signature" };
  }
}

/** Accepts the JSON file text, or the compact `TRACKIT-LIC-1.<base64url(json)>` form. */
export function parseLicenseText(text: string): SignedDoc | null {
  try {
    const t = text.trim();
    const json = t.startsWith("TRACKIT-LIC-1.") ? new TextDecoder().decode(b64urlDecode(t.slice(14))) : t;
    const d = JSON.parse(json);
    return d && d.trackit === 1 ? (d as SignedDoc) : null;
  } catch {
    return null;
  }
}

function isLicensePayload(p: any): p is LicensePayload {
  return !!p && (p.v === 1 || p.v === 2) && p.product === "trackit" && typeof p.licenseId === "string" && typeof p.customerName === "string" &&
    typeof p.issuedAt === "number" && (p.expiresAt === null || typeof p.expiresAt === "number") &&
    Array.isArray(p.devices) && typeof p.maxDevices === "number" && Array.isArray(p.features) && typeof p.seq === "number";
}

export interface CheckInput {
  license: SignedDoc | null;
  publicKeyHex: string;
  deviceCode: string;
  /** This machine's hardware component hashes (v2 tolerant matching). */
  deviceParts?: string[];
  now: number;
  /** Latest verified feed document (already stored locally), if any. */
  feed?: SignedDoc | null;
  /** Highest time ever seen on this machine (anti clock-rollback). */
  lastSeen?: number;
  /** Last time an online check succeeded (or the activation time). */
  lastOnlineOk?: number;
}

const none = (state: LicenseState, extra: Partial<LicenseCheck> = {}): LicenseCheck => ({ state, usable: false, features: [], ...extra });

function deviceAuthorised(p: LicensePayload, devices: string[], code: string, parts: string[]): boolean {
  if (devices.map(normalizeDeviceCode).includes(code)) return true;
  if (p.v < 2 || !p.hw) return false;
  for (const d of devices) {
    const key = normalizeDeviceCode(d);
    const rec = Object.entries(p.hw).find(([k]) => normalizeDeviceCode(k) === key)?.[1];
    if (!rec) continue;
    const eq = (k: number) => !!rec[k] && !!parts[k] && rec[k] === parts[k];
    let n = 0;
    for (let k = 0; k < Math.min(rec.length, parts.length); k++) if (eq(k)) n++;
    // if the license recorded any hardware anchor, at least one must still match (blocks OS-image clones)
    const anchored = HW_ANCHOR_SLOTS.some((k) => !!rec[k]);
    if (n >= HW_MATCH_THRESHOLD && (!anchored || HW_ANCHOR_SLOTS.some(eq))) return true;
  }
  return false;
}

export function checkLicense(i: CheckInput): LicenseCheck {
  if (!i.license) return none("not_activated");
  const v = verifySigned(i.license, i.publicKeyHex);
  if (!v.ok) return none(v.reason);
  if (!isLicensePayload(v.payload)) return none("malformed");
  const p = v.payload;

  let expiresAt = p.expiresAt;
  let devices = p.devices;
  let status: FeedEntry["status"] = "active";

  // A verified feed can revoke/suspend, extend (renew) or re-bind (transfer) — never loosen limits beyond maxDevices.
  if (i.feed) {
    const f = verifySigned(i.feed, i.publicKeyHex);
    if (f.ok) {
      const fp = f.payload as FeedPayload;
      const e = fp?.product === "trackit" ? fp.entries?.[p.licenseId] : undefined;
      if (e && e.seq >= p.seq) {
        status = e.status;
        if (e.expiresAt !== undefined) expiresAt = e.expiresAt;
        if (e.devices && e.devices.length <= p.maxDevices) devices = e.devices;
      }
    }
  }

  const base = { payload: p, effectiveExpiresAt: expiresAt };
  if (devices.length > p.maxDevices) return none("malformed", base);
  const code = normalizeDeviceCode(i.deviceCode);
  if (!deviceAuthorised(p, devices, code, i.deviceParts ?? [])) return none("wrong_device", base);
  if (status === "revoked") return none("revoked", base);
  if (status === "suspended") return none("suspended", base);

  const floor = Math.max(i.lastSeen ?? 0, p.issuedAt);
  if (i.now + CLOCK_TOLERANCE_MS < floor) return none("clock_rollback", base);

  const daysLeft = expiresAt === null ? null : Math.ceil((expiresAt - i.now) / DAY);
  if (expiresAt !== null && i.now > expiresAt) return none("expired", { ...base, daysLeft });

  if (p.onlineCheckDays !== null && p.onlineCheckDays !== undefined) {
    const last = i.lastOnlineOk ?? p.issuedAt;
    if (i.now - last > (p.onlineCheckDays + p.graceDays) * DAY) return none("online_required", { ...base, daysLeft });
  }

  const features = p.features.filter((f): f is Feature => (FEATURES as readonly string[]).includes(f));
  return {
    state: daysLeft !== null && daysLeft <= 14 ? "expiring" : "valid",
    usable: true,
    features,
    daysLeft,
    ...base,
  };
}
