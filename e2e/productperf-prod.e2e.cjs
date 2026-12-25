// Product creation timing on the PRODUCTION/desktop bundle (CSP, real AI cut-out worker). BASE=http://localhost:5302 node e2e/productperf-prod.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5302"; const N = +(process.env.N || 1500);
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const logs = []; page.on("console", (m) => { if (/studio|cutout|error|warn/i.test(m.text())) logs.push(m.text().slice(0, 160)); }); page.on("pageerror", (e) => logs.push("PAGEERR " + e.message));
  await page.addInitScript(() => { localStorage.setItem("trackit-debug-studio", "1"); window.__lt = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({ entryTypes: ["longtask"] }); } catch {} });
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (N) => {
    const open = () => new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const db = await open();
    const put = (store, rows) => new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); const s = tx.objectStore(store); const ids = []; rows.forEach((r) => { const q = s.add(r); q.onsuccess = () => ids.push(q.result); }); tx.oncomplete = () => res(ids); tx.onerror = () => rej(tx.error); });
    await new Promise((r) => { const tx = db.transaction(["settings", "users", "products", "categories"], "readwrite"); for (const s of ["settings", "users", "products", "categories"]) tx.objectStore(s).clear(); tx.oncomplete = r; });
    await put("settings", [{ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" }]);
    const [uid] = await put("users", [{ name: "Admin", role: "admin", active: true, createdAt: Date.now() }]);
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c = document.createElement("canvas"); c.width = 640; c.height = 640; const x = c.getContext("2d");
    for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${Math.random() * 360},70%,50%)`; x.fillRect(Math.random() * 640, Math.random() * 640, 60, 60); }
    const img = c.toDataURL("image/jpeg", 0.9);
    const rows = []; for (let i = 0; i < N; i++) rows.push({ name: `Product ${i} sample`, category: "Cat" + (i % 20), image: img, stock: 5, createdAt: i, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, unit: "unit" });
    await put("products", rows); await put("categories", Array.from({ length: 20 }, (_, i) => ({ name: "Cat" + i, createdAt: i })));
    db.close();
  }, N);
  require("fs").existsSync("/tmp/photo.jpg") || process.exit(2);
  await page.goto(BASE + "/catalog?tab=products"); await page.waitForTimeout(3500);
  const T = {};
  for (let round = 1; round <= 3; round++) {
    let t0 = Date.now(); await page.getByRole("button", { name: /New product/i }).first().click();
    const name = page.getByPlaceholder("e.g. oil..."); await name.waitFor(); T[`open${round}`] = Date.now() - t0;
    t0 = Date.now(); await name.pressSequentially(`New Item ${round} Product`, { delay: 0 }); T[`type${round}`] = Date.now() - t0;
    t0 = Date.now(); await page.locator('[role="dialog"] input[type="file"]').setInputFiles("/tmp/photo.jpg");
    await page.waitForFunction(() => !document.querySelector('[role="dialog"] .animate-spin') && document.querySelector('[role="dialog"] img[alt="preview"]'), null, { timeout: 180000, polling: 100 }); T[`image${round}`] = Date.now() - t0;
    // is the UI responsive while processing? measure input latency next time
    t0 = Date.now(); await page.locator('[role="dialog"] button.w-full').last().click();
    await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 60000 }); T[`save${round}`] = Date.now() - t0;
  }
  console.log(JSON.stringify(T)); console.log(logs.slice(0, 40).join("\n")); console.log("longtasks(ms):", JSON.stringify(await page.evaluate(() => window.__lt)));
  await b.close();
})();
