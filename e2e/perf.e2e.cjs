// Performance profile with a big dataset. BASE=... N=3000 node e2e/perf.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199"; const N = +(process.env.N || 3000);
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--enable-precise-memory-info"] }); const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto(BASE + "/");
  console.log("seeding", N, "products + sales/purchases/movements ...");
  await page.evaluate(async (N) => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c = document.createElement("canvas"); c.width = c.height = 400; const x = c.getContext("2d");
    const img = (h) => { x.fillStyle = `hsl(${h} 60% 55%)`; x.fillRect(0, 0, 400, 400); for (let i = 0; i < 40; i++) { x.fillStyle = `hsl(${(h + i * 9) % 360} 70% ${30 + i}%)`; x.fillRect(i * 9, (i * 37) % 380, 60, 20); } return c.toDataURL("image/jpeg", 0.9); };
    const cats = ["A", "B", "C", "D", "E", "F", "G", "H"]; for (const n of cats) await db.categories.add({ name: n, createdAt: Date.now() });
    const customers = []; for (let i = 0; i < 300; i++) customers.push(await db.customers.add({ name: "Customer " + i, createdAt: Date.now() }));
    const sup = await db.suppliers.add({ name: "Sup", createdAt: Date.now() });
    const ids = []; const rows = [];
    for (let i = 0; i < N; i++) rows.push({ name: "Product number " + i, category: cats[i % 8], stock: 50 + (i % 100), createdAt: Date.now() + i, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 5, lastPurchasePrice: 5, image: i % 2 ? img(i % 360) : undefined, barcode: String(100000 + i) });
    const pk = await db.products.bulkAdd(rows, { allKeys: true }); ids.push(...pk);
    const sales = []; for (let i = 0; i < N * 2; i++) { const p = ids[i % ids.length]; sales.push({ customerId: customers[i % 300], customerName: "Customer " + (i % 300), date: Date.now() - i * 600e3, items: [{ productId: p, productName: "Product number " + (i % N), quantity: 2, unitSellPrice: 8, lineTotal: 16, unitCost: 5 }], total: 16, paid: i % 4 ? 16 : 4, profit: 6, invoiceNumber: "S-" + String(i + 1).padStart(6, "0"), remaining: i % 4 ? 0 : 12 }); }
    await db.sales.bulkAdd(sales);
    const pur = []; for (let i = 0; i < N; i++) pur.push({ productId: ids[i % ids.length], supplierId: sup, quantity: 5, unitPrice: 5, total: 25, paid: 25, date: Date.now() - i * 900e3, groupId: Date.now() - i * 900e3, invoiceNumber: "P-" + String(i + 1).padStart(6, "0"), remaining: 0, paymentMethod: "cash" });
    await db.purchases.bulkAdd(pur);
    const mv = []; for (let i = 0; i < N * 3; i++) mv.push({ productId: ids[i % ids.length], productName: "P", type: "sale", quantity: 1, stockBefore: 10, stockAfter: 9, date: Date.now() - i * 300e3 }); await db.movements.bulkAdd(mv);
  }, N);
  const routes = ["/", "/sales", "/purchases", "/catalog", "/stock", "/history", "/debts", "/customers", "/profits", "/activity"];
  const res = [];
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(() => { window.__lt = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lt += e.duration))).observe({ entryTypes: ["longtask"] }); });
  for (let pass = 0; pass < 2; pass++) for (const r of routes) {
    await page.evaluate(() => (window.__lt = 0));
    const t0 = Date.now();
    await page.locator(`a[href="${r}"]`).first().click({ timeout: 3000 }).catch(() => {});
    // time until the main thread is idle for 2 consecutive frames after click
    await page.evaluate(() => new Promise((res) => { let n = 0; const f = () => { n++; n >= 6 ? res() : requestAnimationFrame(f); }; requestAnimationFrame(f); }));
    const dt = Date.now() - t0; await page.waitForTimeout(600);
    const lt = await page.evaluate(() => Math.round(window.__lt));
    if (pass === 1) res.push({ route: r, clickToFramesMs: dt, longTaskMs: lt, heapMB: await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6)) });
  }
  console.table(res);
  // interaction latency on the POS screen with the big catalogue
  await page.locator('a[href="/sales"]').first().click(); await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({ entryTypes: ["longtask"] }); });
  const search = page.locator("input").first(); await search.click();
  let t0 = Date.now(); await search.pressSequentially("Product number 12", { delay: 30 }); await page.waitForTimeout(400);
  console.log("POS search typing (17 chars) ms:", Date.now() - t0, "longtasks:", JSON.stringify(await page.evaluate(() => window.__lt)));
  await page.evaluate(() => (window.__lt = []));
  const adds = [];
  for (let i = 0; i < 6; i++) { t0 = Date.now(); await page.locator(".pos-catalog-item").nth(i).click(); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); adds.push(Date.now() - t0); }
  console.log("add-to-cart ms:", adds.join(", "), "longtasks:", JSON.stringify(await page.evaluate(() => window.__lt)));
  const heap = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6));
  console.log("heap MB", heap);
  await b.close();
})();
