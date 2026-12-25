// Raw IndexedDB helpers so the same e2e runs against the production/desktop bundle (no /src imports available there).
exports.seed = async (page, { products = [], categories = [], settings = {} }) => {
  await page.evaluate(async ({ products, categories, settings }) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const stores = ["settings", "users", "products", "categories"];
    const tx0 = db.transaction(stores, "readwrite"); stores.forEach((s) => tx0.objectStore(s).clear()); await new Promise((r) => (tx0.oncomplete = r));
    const add = (store, rows) => new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); const ids = []; rows.forEach((r) => { const q = tx.objectStore(store).add(r); q.onsuccess = () => ids.push(q.result); }); tx.oncomplete = () => res(ids); tx.onerror = () => rej(tx.error); });
    await add("settings", [{ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4", ...settings }]);
    const [uid] = await add("users", [{ name: "Admin", role: "admin", active: true, createdAt: Date.now() }]);
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    if (categories.length) await add("categories", categories.map((name, i) => ({ name, createdAt: i + 1 })));
    if (products.length) await add("products", products);
    db.close();
  }, { products, categories, settings });
};
exports.dump = (page, store) => page.evaluate(async (store) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const rows = await new Promise((res) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); }); db.close(); return rows;
}, store);
// write(page, store, { patch: {field: value}, add: row }) — declarative so it works under the desktop CSP (no eval).
exports.write = (page, store, op) => page.evaluate(async ({ store, op }) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  await new Promise((res, rej) => {
    const tx = db.transaction(store, "readwrite"); const s = tx.objectStore(store);
    if (op.patch) s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { c.update({ ...c.value, ...op.patch }); c.continue(); } };
    if (op.add) s.add(op.add);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  }); db.close();
}, { store, op });
