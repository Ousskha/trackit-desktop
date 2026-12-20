/**
 * Encrypted local license storage. Lives in its OWN IndexedDB database
 * ("trackit_lic"), so business backups, restores and factory reset never touch it.
 * Records are AES-256-GCM encrypted with a non-extractable WebCrypto key.
 * This hides/hardens local state against casual editing; the real guarantee is
 * the Ed25519 signature checked on every start (see core.ts).
 */
const DB = "trackit_lic";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function rawGet<T>(k: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE).objectStore(STORE).get(k);
    q.onsuccess = () => res(q.result as T);
    q.onerror = () => rej(q.error);
  });
}
async function rawSet(k: string, v: unknown): Promise<void> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(v, k);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

let keyP: Promise<CryptoKey> | null = null;
function getKey(): Promise<CryptoKey> {
  return (keyP ??= (async () => {
    let k = await rawGet<CryptoKey>("k");
    if (!k) {
      k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      await rawSet("k", k);
    }
    return k;
  })());
}

export async function secureSet(name: string, value: unknown): Promise<void> {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(name) }, key, data);
  await rawSet("v:" + name, { iv, ct });
}
export async function secureGet<T>(name: string): Promise<T | null> {
  try {
    const rec = await rawGet<{ iv: Uint8Array; ct: ArrayBuffer }>("v:" + name);
    if (!rec) return null;
    const key = await getKey();
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: rec.iv, additionalData: new TextEncoder().encode(name) }, key, rec.ct);
    return JSON.parse(new TextDecoder().decode(pt)) as T;
  } catch {
    return null; // tampered/unreadable => treated as absent
  }
}
export async function secureDel(name: string): Promise<void> {
  const db = await open();
  await new Promise<void>((res) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete("v:" + name);
    tx.oncomplete = () => res();
  });
}

/** Random per-installation id; basis of the device code. */
export async function getInstallId(): Promise<string> {
  let id = await secureGet<string>("installId");
  if (!id) {
    try { id = localStorage.getItem("trackit.iid.mirror"); } catch {}
    if (!id || !/^[0-9a-f]{32}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    }
    await secureSet("installId", id);
  }
  try { localStorage.setItem("trackit.iid.mirror", id); } catch {}
  return id;
}
