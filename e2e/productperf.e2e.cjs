// Product creation: timings with a large catalogue + a real photo. BASE=... node e2e/productperf.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
const N = +(process.env.N || 1500);
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  page.on("pageerror", (e) => console.log("PAGEERR", e.message));
  await page.addInitScript(() => { const s = document.createElement("style"); s.textContent = "vite-error-overlay{display:none!important}"; document.addEventListener("DOMContentLoaded", () => document.head.appendChild(s)); });
  await page.goto(BASE + "/");
  await page.evaluate(async (N) => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c = document.createElement("canvas"); c.width = 640; c.height = 640; const x = c.getContext("2d");
    for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${Math.random() * 360},70%,50%)`; x.fillRect(Math.random() * 640, Math.random() * 640, 60, 60); }
    const img = c.toDataURL("image/jpeg", 0.9);
    const rows = []; for (let i = 0; i < N; i++) rows.push({ name: `Product ${i} sample`, category: "Cat" + (i % 20), image: img, stock: 5, createdAt: i, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, unit: "unit" });
    await db.products.bulkAdd(rows); for (let i = 0; i < 20; i++) await db.categories.add({ name: "Cat" + i, createdAt: i });
  }, N);
  // real-sized busy photo
  const photo = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 3000; c.height = 2000; const x = c.getContext("2d");
    for (let i = 0; i < 3000; i++) { x.fillStyle = `hsl(${Math.random() * 360},70%,50%)`; x.fillRect(Math.random() * 3000, Math.random() * 2000, 80, 80); }
    x.fillStyle = "#fff"; x.beginPath(); x.arc(1500, 1000, 500, 0, 7); x.fill();
    return c.toDataURL("image/jpeg", 0.92).split(",")[1];
  });
  require("fs").writeFileSync("/tmp/photo.jpg", Buffer.from(photo, "base64"));
  await page.goto(BASE + "/catalog?tab=products"); await page.waitForTimeout(3000);
  const T = {};
  for (let round = 1; round <= 4; round++) {
    let t0 = Date.now();
    await page.getByRole("button", { name: /New product/i }).first().click();
    const name = page.getByPlaceholder("e.g. oil..."); await name.waitFor(); T[`open${round}`] = Date.now() - t0;
    t0 = Date.now(); await name.pressSequentially(`New Item ${round} Product`, { delay: 0 }); T[`type${round}`] = Date.now() - t0;
    if (round <= 2) {
      t0 = Date.now(); await page.locator('[role="dialog"] input[type="file"]').setInputFiles("/tmp/photo.jpg");
      await page.locator('[role="dialog"] img[alt="preview"], [role="dialog"] .animate-spin').first().waitFor({ timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector('[role="dialog"] .animate-spin'), null, { timeout: 120000 }); T[`image${round}`] = Date.now() - t0;
    }
    t0 = Date.now(); await page.locator('[role="dialog"] button.w-full').last().click();
    await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 60000 }); T[`save${round}`] = Date.now() - t0;
  }
  console.log(JSON.stringify(T));
  const longTasks = await page.evaluate(() => performance.getEntriesByType("longtask").length);
  console.log("heap MB", await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6)));
  await b.close();
})();
