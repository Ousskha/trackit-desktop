import { useSyncExternalStore } from "react";
import { checkLicense, deviceCodeFromInstallId, parseLicenseText, verifySigned, type Feature, type LicenseCheck, type SignedDoc, type FeedPayload } from "./core";
import { getInstallId, secureDel, secureGet, secureSet } from "./store";
import { isDesktop } from "@/lib/platform";

const PUBKEY: string = (import.meta.env.VITE_TRACKIT_PUBKEY as string | undefined)?.trim() || "";
declare const __TRACKIT_BUILD_KIND__: string;
/** Stamped by vite.config.js at build time. There is NO runtime/env switch to turn enforcement off. */
export const BUILD_KIND: "release" | "unlicensed-test" = typeof __TRACKIT_BUILD_KIND__ !== "undefined" && __TRACKIT_BUILD_KIND__ === "unlicensed-test" ? "unlicensed-test" : "release";
/**
 * Web/browser fallback only (the commercial product is the desktop app): enforced in every production
 * build unless it is explicitly an unlicensed-test build. On desktop the Rust core decides (see `native`).
 */
const WEB_ENFORCED: boolean = import.meta.env.PROD && BUILD_KIND === "release";

export interface RuntimeState {
  ready: boolean;
  deviceCode: string;
  check: LicenseCheck;
  configured: boolean;
  /** true ⇒ the app is locked unless check.usable. On desktop this value comes from the Rust binary; fail-closed until known. */
  enforced: boolean;
  buildKind: "release" | "unlicensed-test";
  native: boolean;
  requestCode: string;
  lowEntropy: boolean;
  nativeIdentity: boolean;
  vaultKind: string;
  lastOnlineOk: number | null;
  error: string | null;
}
const EMPTY: LicenseCheck = { state: "not_activated", usable: false, features: [] };
const DESKTOP = isDesktop();
let state: RuntimeState = {
  ready: false, deviceCode: "", check: EMPTY, configured: DESKTOP ? true : !!PUBKEY,
  enforced: DESKTOP ? true : WEB_ENFORCED, buildKind: DESKTOP ? "release" : BUILD_KIND,
  native: DESKTOP, requestCode: "", lowEntropy: false, nativeIdentity: false, vaultKind: "", lastOnlineOk: null, error: null,
};

/* ---------- native (Tauri) path: Rust owns identity, vault, signature verification ---------- */
interface NativeStatus {
  check: LicenseCheck; device: { code: string; native: boolean; lowEntropy: boolean }; requestCode: string;
  buildKind: "release" | "unlicensed-test"; enforced: boolean; publicKeyConfigured: boolean; vaultKind: string; lastOnlineOk: number | null;
}
async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}
function applyNative(n: NativeStatus) {
  set({
    ready: true, check: n.check, deviceCode: n.device.code, requestCode: n.requestCode, enforced: n.enforced, buildKind: n.buildKind,
    configured: n.publicKeyConfigured, nativeIdentity: n.device.native, lowEntropy: n.device.lowEntropy, vaultKind: n.vaultKind, lastOnlineOk: n.lastOnlineOk, error: null,
  });
}
async function nativeRefresh() {
  try { applyNative(await call<NativeStatus>("license_status")); }
  catch (e) { set({ ready: true, error: String(e) }); } // stays enforced (fail closed)
}
const subs = new Set<() => void>();
const set = (s: Partial<RuntimeState>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };

let license: SignedDoc | null = null;
let feed: SignedDoc | null = null;
let lastSeen = 0;
let lastOnlineOk = 0;
let installId = "";

async function persistClock(now: number) {
  if (now > lastSeen) { lastSeen = now; await secureSet("lastSeen", lastSeen); }
}

export async function recompute() {
  const now = Date.now();
  const check = checkLicense({ license, publicKeyHex: PUBKEY, deviceCode: state.deviceCode, now, feed, lastSeen, lastOnlineOk });
  // only ratchet the clock forward while the license is otherwise sane
  if (check.usable) await persistClock(now);
  set({ check });
}

let booted = false;
export async function initLicense() {
  if (booted) return;
  booted = true;
  if (DESKTOP) {
    await nativeRefresh();
    void refreshFeed();
    setInterval(() => void nativeRefresh(), 60_000);
    window.addEventListener("online", () => void refreshFeed());
    return;
  }
  installId = await getInstallId();
  license = await secureGet<SignedDoc>("license");
  feed = await secureGet<SignedDoc>("feed");
  lastSeen = (await secureGet<number>("lastSeen")) ?? 0;
  lastOnlineOk = (await secureGet<number>("lastOnlineOk")) ?? 0;
  set({ deviceCode: deviceCodeFromInstallId(installId), ready: true });
  await recompute();
  void refreshFeed();
  setInterval(() => void recompute(), 60_000);
  window.addEventListener("online", () => void refreshFeed());
}

export type ImportResult = "ok" | LicenseCheck["state"];
export async function importLicense(text: string): Promise<ImportResult> {
  if (DESKTOP) {
    try {
      const r = await call<{ ok: boolean; reason: string | null; status: NativeStatus }>("license_import", { text });
      applyNative(r.status);
      if (r.ok) { void refreshFeed(); return "ok"; }
      return (r.reason === "unreadable" || r.reason === "older" || r.reason === "storage" ? "malformed" : r.reason) as ImportResult;
    } catch { return "malformed"; }
  }
  const doc = parseLicenseText(text);
  if (!doc) return "malformed";
  const c = checkLicense({ license: doc, publicKeyHex: PUBKEY, deviceCode: state.deviceCode, now: Date.now(), lastSeen });
  if (!c.usable) return c.state;
  // never accept an older document for the same licence than the one installed
  if (license) {
    const cur = verifySigned(license, PUBKEY);
    if (cur.ok && (cur.payload as any).licenseId === c.payload!.licenseId && (cur.payload as any).seq > c.payload!.seq) return "malformed";
  }
  license = doc;
  lastOnlineOk = Date.now();
  await secureSet("license", doc);
  await secureSet("lastOnlineOk", lastOnlineOk);
  await recompute();
  void refreshFeed();
  return "ok";
}

export async function removeLicense() {
  if (DESKTOP) { try { applyNative(await call<NativeStatus>("license_remove")); } catch { /* keep state */ } return; }
  license = null; feed = null;
  await secureDel("license"); await secureDel("feed");
  await recompute();
}

/** Optional online status check: fetches a signed feed; works with any static file host. */
export async function refreshFeed(): Promise<"ok" | "offline" | "none" | "invalid"> {
  if (DESKTOP) {
    try {
      const r = await call<string>("license_refresh_feed");
      await nativeRefresh();
      return (r === "ok" || r === "offline" || r === "none") ? r : "invalid";
    } catch { return "offline"; }
  }
  const url = state.check.payload?.feedUrl;
  if (!url || !PUBKEY) return "none";
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return "offline";
    const doc = (await r.json()) as SignedDoc;
    const v = verifySigned(doc, PUBKEY);
    if (!v.ok) return "invalid";
    const fp = v.payload as FeedPayload;
    if (fp.product !== "trackit" || typeof fp.issuedAt !== "number") return "invalid";
    if (feed) {
      const cur = verifySigned(feed, PUBKEY);
      if (cur.ok && (cur.payload as FeedPayload).issuedAt > fp.issuedAt) return "ok"; // stale replay
    }
    feed = doc;
    lastOnlineOk = Date.now();
    await secureSet("feed", doc);
    await secureSet("lastOnlineOk", lastOnlineOk);
    await recompute();
    return "ok";
  } catch {
    return "offline";
  }
}

export function useLicense(): RuntimeState {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
}
export function hasFeature(s: RuntimeState, f: Feature | undefined): boolean {
  if (!s.enforced || !f) return true;
  return s.check.usable && s.check.features.includes(f);
}
