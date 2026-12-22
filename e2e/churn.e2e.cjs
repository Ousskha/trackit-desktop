const { chromium } = require("playwright");
const BASE = "http://localhost:5199";
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext()).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => m.type() === "error" && !/404 Error|Failed to load/.test(m.text()) && errs.push(m.text().slice(0, 150)));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    for (let i = 0; i < 50; i++) await db.products.add({ name: "P" + i, category: "", stock: 0, createdAt: Date.now() + i, marginNormal: 1, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 1, lastPurchasePrice: 1 });
  });
  await page.goto(BASE + "/stock"); await page.waitForTimeout(500);
  const ops = page.evaluate(async () => {
    const ops = await import("/src/lib/stock-ops.ts"); const { db } = await import("/src/lib/db.ts");
    const ps = await db.products.toArray(); let n = 0;
    await Promise.all(ps.slice(0, 30).map((p) => ops.recordStockPurchase({ requestId: ops.newRequestId(), productId: p.id, quantity: 3, unitCost: 2, date: Date.now(), paymentMethod: "cash", paid: 6 }).then(() => n++)));
    return { n, docs: await db.stockDocs.count(), seqs: new Set((await db.stockDocs.toArray()).map((d) => d.number)).size, purchases: await db.purchases.count() };
  });
  for (let k = 0; k < 3; k++) for (const h of ["/products", "/debts", "/", "/history", "/purchases", "/stock"]) { await page.locator(`a[href="${h}"]`).first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150); }
  console.log("concurrent purchases:", JSON.stringify(await ops), "errors:", JSON.stringify(errs));
  await b.close();
})();
