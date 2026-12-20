// Trackit MASTER — owner-only licensing engine. NEVER ship this folder to customers.
// Free/open-source crypto only: @noble (Ed25519, SHA-256), Node crypto (scrypt, AES-256-GCM, HMAC), fflate (zip).
import { ed25519 } from "@noble/curves/ed25519";
import { zipSync, strToU8 } from "fflate";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  FEATURES, b64urlEncode, bytesToHex, hexToBytes, normalizeDeviceCode,
} from "../src/lib/license/core.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DAY = 86_400_000;
export const DURATIONS = { monthly: 30, quarterly: 91, semiannual: 182, annual: 365 };

export class Master {
  constructor(dir = process.env.TRACKIT_MASTER_DIR || path.join(here, "data")) {
    this.dir = dir;
    this.keyFile = path.join(dir, "owner-key.enc.json");
    this.dbFile = path.join(dir, "db.json");
    this.auditFile = path.join(dir, "audit.log");
    this.priv = null; this.auditKey = null;
  }
  get initialized() { return fs.existsSync(this.keyFile); }

  /* ---------- key vault ---------- */
  static kdf(pass, salt) { return crypto.scryptSync(pass, salt, 64, { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }); }

  /** Creates the owner keypair LOCALLY. The private key is stored only encrypted by the passphrase. */
  init(passphrase) {
    if (this.initialized) throw new Error("already initialized");
    if (typeof passphrase !== "string" || passphrase.length < 10) throw new Error("passphrase must be at least 10 characters");
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const priv = ed25519.utils.randomPrivateKey();
    const pub = bytesToHex(ed25519.getPublicKey(priv));
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const k = Master.kdf(passphrase, salt);
    const c = crypto.createCipheriv("aes-256-gcm", k.subarray(0, 32), iv);
    const ct = Buffer.concat([c.update(priv), c.final()]);
    fs.writeFileSync(this.keyFile, JSON.stringify({ v: 1, pub, salt: salt.toString("hex"), iv: iv.toString("hex"), ct: ct.toString("hex"), tag: c.getAuthTag().toString("hex") }), { mode: 0o600 });
    fs.writeFileSync(this.dbFile, JSON.stringify({ customers: {}, licenses: {} }, null, 2), { mode: 0o600 });
    this.unlock(passphrase);
    this.audit("init", { pub });
    return pub;
  }
  get publicKey() { return JSON.parse(fs.readFileSync(this.keyFile, "utf8")).pub; }
  unlock(passphrase) {
    const f = JSON.parse(fs.readFileSync(this.keyFile, "utf8"));
    const k = Master.kdf(passphrase, Buffer.from(f.salt, "hex"));
    try {
      const d = crypto.createDecipheriv("aes-256-gcm", k.subarray(0, 32), Buffer.from(f.iv, "hex"));
      d.setAuthTag(Buffer.from(f.tag, "hex"));
      this.priv = new Uint8Array(Buffer.concat([d.update(Buffer.from(f.ct, "hex")), d.final()]));
    } catch { throw new Error("wrong passphrase"); }
    this.auditKey = k.subarray(32, 64);
    return true;
  }
  lock() { this.priv?.fill(0); this.priv = null; this.auditKey = null; }
  need() { if (!this.priv) throw new Error("locked"); }

  /* ---------- storage ---------- */
  load() { return JSON.parse(fs.readFileSync(this.dbFile, "utf8")); }
  save(db) { const t = this.dbFile + ".tmp"; fs.writeFileSync(t, JSON.stringify(db, null, 2), { mode: 0o600 }); fs.renameSync(t, this.dbFile); }

  /* ---------- tamper-evident audit log (hash chain + HMAC keyed by the owner passphrase) ---------- */
  audit(action, data = {}) {
    this.need();
    const lines = fs.existsSync(this.auditFile) ? fs.readFileSync(this.auditFile, "utf8").split("\n").filter(Boolean) : [];
    const prev = lines.length ? JSON.parse(lines.at(-1)).mac : "GENESIS";
    const body = JSON.stringify({ n: lines.length, ts: Date.now(), action, data });
    const mac = crypto.createHmac("sha256", this.auditKey).update(prev + body).digest("hex");
    fs.appendFileSync(this.auditFile, JSON.stringify({ body, prev, mac }) + "\n", { mode: 0o600 });
  }
  verifyAudit() {
    this.need();
    if (!fs.existsSync(this.auditFile)) return { ok: true, entries: 0 };
    let prev = "GENESIS", n = 0;
    for (const line of fs.readFileSync(this.auditFile, "utf8").split("\n").filter(Boolean)) {
      let e; try { e = JSON.parse(line); } catch { return { ok: false, at: n }; }
      const mac = crypto.createHmac("sha256", this.auditKey).update(prev + e.body).digest("hex");
      if (e.prev !== prev || e.mac !== mac || JSON.parse(e.body).n !== n) return { ok: false, at: n };
      prev = e.mac; n++;
    }
    return { ok: true, entries: n };
  }
  readAudit() { return fs.existsSync(this.auditFile) ? fs.readFileSync(this.auditFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(JSON.parse(l).body)) : []; }

  /* ---------- signing ---------- */
  sign(obj) {
    this.need();
    const payload = JSON.stringify(obj);
    return { trackit: 1, payload, sig: b64urlEncode(ed25519.sign(new TextEncoder().encode(payload), this.priv)) };
  }
  static toFileText(doc) { return JSON.stringify(doc, null, 2); }
  static toCompact(doc) { return "TRACKIT-LIC-1." + b64urlEncode(new TextEncoder().encode(JSON.stringify(doc))); }

  /* ---------- customers ---------- */
  addCustomer({ name, phone = "", email = "", notes = "" }) {
    if (!name?.trim()) throw new Error("name required");
    const db = this.load();
    const id = "C-" + crypto.randomBytes(4).toString("hex").toUpperCase();
    db.customers[id] = { id, name: name.trim(), phone, email, notes, createdAt: Date.now() };
    this.save(db); this.audit("customer.add", { id, name });
    return db.customers[id];
  }

  /* ---------- licenses ---------- */
  _payload(l) {
    return {
      v: l.hw ? 2 : 1, product: "trackit", licenseId: l.licenseId, customerId: l.customerId, customerName: l.customerName,
      issuedAt: l.issuedAt, expiresAt: l.expiresAt, devices: l.devices, maxDevices: l.maxDevices,
      features: l.features, seq: l.seq, ...(l.feedUrl ? { feedUrl: l.feedUrl } : {}),
      onlineCheckDays: l.onlineCheckDays, graceDays: l.graceDays,
      ...(l.hw ? { hw: l.hw } : {}),
    };
  }
  _expiry(duration, now, base = now) {
    if (duration === "permanent") return null;
    if (typeof duration === "number") return base + duration * DAY;
    if (DURATIONS[duration]) return base + DURATIONS[duration] * DAY;
    throw new Error("unknown duration");
  }
  issue({ customerId, duration = "annual", devices = [], maxDevices = 1, features = [...FEATURES], feedUrl = "", onlineCheckDays = null, graceDays = 30, hw = null, now = Date.now() }) {
    this.need();
    const db = this.load();
    const c = db.customers[customerId]; if (!c) throw new Error("unknown customer");
    devices = devices.map(normalizeDeviceCode);
    for (const d of devices) if (!/^TK-([0-9A-F]{4}-){4}[0-9A-F]{4}$/.test(d)) throw new Error("bad device code: " + d);
    if (devices.length > maxDevices) throw new Error("more devices than maxDevices");
    if (!devices.length) throw new Error("at least one device code required");
    for (const f of features) if (!FEATURES.includes(f)) throw new Error("unknown feature " + f);
    const licenseId = "L-" + crypto.randomBytes(5).toString("hex").toUpperCase();
    const l = { licenseId, customerId, customerName: c.name, status: "active", seq: 1, issuedAt: now, expiresAt: this._expiry(duration, now), duration, devices, maxDevices, features, feedUrl, onlineCheckDays, graceDays, ...(hw ? { hw } : {}), history: [{ ts: now, action: "issue", seq: 1 }] };
    db.licenses[licenseId] = l; this.save(db);
    this.audit("license.issue", { licenseId, customerId, duration, devices, features });
    return { license: l, doc: this.sign(this._payload(l)) };
  }
  _mut(licenseId, action, fn, now = Date.now()) {
    this.need();
    const db = this.load(); const l = db.licenses[licenseId]; if (!l) throw new Error("unknown license");
    fn(l);
    l.seq += 1; l.history.push({ ts: now, action, seq: l.seq });
    this.save(db); this.audit("license." + action, { licenseId, seq: l.seq });
    return { license: l, doc: this.sign(this._payload(l)) };
  }
  renew(licenseId, duration, now = Date.now()) {
    return this._mut(licenseId, "renew", (l) => {
      if (l.status === "revoked") throw new Error("revoked licenses cannot be renewed");
      const base = l.expiresAt && l.expiresAt > now ? l.expiresAt : now;
      l.expiresAt = this._expiry(duration, now, base); l.status = "active";
    }, now);
  }
  setFeatures(licenseId, features) {
    for (const f of features) if (!FEATURES.includes(f)) throw new Error("unknown feature " + f);
    return this._mut(licenseId, "features", (l) => { l.features = features; });
  }
  suspend(licenseId) { return this._mut(licenseId, "suspend", (l) => { if (l.status === "revoked") throw new Error("already revoked"); l.status = "suspended"; }); }
  resume(licenseId) { return this._mut(licenseId, "resume", (l) => { if (l.status === "revoked") throw new Error("already revoked"); l.status = "active"; }); }
  revoke(licenseId) { return this._mut(licenseId, "revoke", (l) => { l.status = "revoked"; }); }
  /** Authorised device replacement: only the owner can do this (it needs the private key). */
  transfer(licenseId, oldCode, newCode, newParts = null) {
    oldCode = normalizeDeviceCode(oldCode); newCode = normalizeDeviceCode(newCode);
    if (!/^TK-([0-9A-F]{4}-){4}[0-9A-F]{4}$/.test(newCode)) throw new Error("bad device code");
    return this._mut(licenseId, "transfer", (l) => {
      if (!l.devices.includes(oldCode)) throw new Error("old device not on license");
      l.devices = l.devices.map((d) => (d === oldCode ? newCode : d));
      if (l.hw) { delete l.hw[oldCode]; if (newParts) l.hw[newCode] = newParts; }
    });
  }
  addDevice(licenseId, code, parts = null) {
    code = normalizeDeviceCode(code);
    return this._mut(licenseId, "addDevice", (l) => {
      if (l.devices.length >= l.maxDevices) throw new Error("device limit reached");
      if (!l.devices.includes(code)) l.devices.push(code);
      if (parts) (l.hw ??= {})[code] = parts;
    });
  }
  docFor(licenseId) { const l = this.load().licenses[licenseId]; if (!l) throw new Error("unknown license"); return this.sign(this._payload(l)); }
  list({ status, q } = {}) {
    const now = Date.now();
    return Object.values(this.load().licenses)
      .map((l) => ({ ...l, effective: l.status !== "active" ? l.status : l.expiresAt !== null && l.expiresAt < now ? "expired" : "active" }))
      .filter((l) => (!status || l.effective === status) && (!q || JSON.stringify([l.licenseId, l.customerName, l.devices]).toLowerCase().includes(q.toLowerCase())));
  }

  /** Signed status feed: publish this file on any static host (GitHub Pages, Netlify free, your own server). */
  buildFeed(now = Date.now()) {
    const entries = {};
    for (const l of Object.values(this.load().licenses)) entries[l.licenseId] = { status: l.status, seq: l.seq, expiresAt: l.expiresAt, devices: l.devices };
    return this.sign({ v: 1, product: "trackit", issuedAt: now, entries });
  }

  /** Customer package: signed license + info sheet. The installer is the SAME build for every customer. */
  exportPackage(licenseId, { installerNote = "Use the shared Trackit installer / URL provided by the owner." } = {}) {
    const l = this.load().licenses[licenseId]; if (!l) throw new Error("unknown license");
    const doc = this.docFor(licenseId);
    const info = [
      "TRACKIT — License package", "",
      `Customer : ${l.customerName}`, `License  : ${l.licenseId}`,
      `Expires  : ${l.expiresAt ? new Date(l.expiresAt).toISOString().slice(0, 10) : "permanent"}`,
      `Devices  : ${l.devices.join(", ")} (max ${l.maxDevices})`, `Modules  : ${l.features.join(", ")}`, "",
      "How to activate", "1. Install / open Trackit on the authorised device.", "2. On the activation screen choose 'Import license file' and select license.trackit.json (or paste license-compact.txt).",
      "3. The license only works on the device code listed above. Keep this file private.", "", installerNote, "",
    ].join("\n");
    const zip = zipSync({ "license.trackit.json": strToU8(Master.toFileText(doc)), "license-compact.txt": strToU8(Master.toCompact(doc)), "INFO.txt": strToU8(info) });
    this.audit("package.export", { licenseId });
    return Buffer.from(zip);
  }

  /** Encrypted-at-rest by construction (key is already encrypted); copy db + key + audit to a safe place. */
  backup(destDir) {
    fs.mkdirSync(destDir, { recursive: true, mode: 0o700 });
    for (const f of [this.keyFile, this.dbFile, this.auditFile]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(destDir, path.basename(f)));
    if (this.priv) this.audit("backup", { destDir });
  }
}
