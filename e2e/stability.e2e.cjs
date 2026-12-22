// Stability stress test: BASE=http://localhost:5199 ROUNDS=6 node e2e/stability.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
const ROUNDS = +(process.env.ROUNDS || 6);
const ROUTES = ["/", "/sales", "/sales/new", "/purchases", "/purchases/new", "/products", "/products/new", "/categories", "/catalog", "/catalogue-pdf", "/customers", "/suppliers", "/stock", "/stock?tab=documents", "/stock?tab=movements", "/debts", "/debts?tab=loans", "/expenses", "/history", "/history?tab=purchases", "/profits", "/activity", "/nope-404"];
const issues = [];
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  let cur = "?";
  page.on("pageerror", (e) => issues.push({ route: cur, kind: "pageerror", msg: e.message.slice(0, 200) }));
  page.on("console", (m) => { if (m.type() === "error") { const t = m.text(); if (!/favicon|Failed to load resource|404 Error: User attempted/.test(t)) issues.push({ route: cur, kind: "console", msg: t.slice(0, 200) }); } });
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts");
    await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 3, purchaseSeq: 2, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    await db.categories.add({ name: "Cat", createdAt: Date.now() });
    const c = await db.customers.add({ name: "Cust", createdAt: Date.now() }); const s = await db.suppliers.add({ name: "Sup", createdAt: Date.now() });
    const ids = [];
    for (let i = 0; i < 300; i++) ids.push(await db.products.add({ name: "P" + i, category: "Cat", stock: 10 + i, createdAt: Date.now() + i, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 5, lastPurchasePrice: 5 }));
    for (let i = 0; i < 40; i++) {
      await db.sales.add({ customerId: c, customerName: "Cust", date: Date.now() - i * 3600e3, items: [{ productId: ids[i], productName: "P" + i, quantity: 2, unitSellPrice: 8, lineTotal: 16, unitCost: 5 }], total: 16, paid: i % 3 ? 16 : 5, profit: 6, invoiceNumber: "S-" + String(i + 1).padStart(6, "0"), remaining: i % 3 ? 0 : 11 });
      await db.purchases.add({ productId: ids[i], supplierId: s, quantity: 5, unitPrice: 5, total: 25, paid: i % 2 ? 25 : 0, date: Date.now() - i * 7200e3, groupId: Date.now() - i * 7200e3, invoiceNumber: "P-" + String(i + 1).padStart(6, "0"), remaining: i % 2 ? 0 : 25, paymentMethod: "cash" });
    }
    await db.expenses.add({ description: "Rent", amount: 100, category: "x", date: Date.now() });
  });
  const blank = []; const heaps = [];
  for (let r = 0; r < ROUNDS; r++) {
    for (const route of ROUTES) {
      cur = route;
      await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(350);
      const info = await page.evaluate(() => ({ len: (document.body.innerText || "").trim().length, crash: /Something went wrong|Try again|Unexpected Application Error/i.test(document.body.innerText || "") }));
      if (info.len < 15 && route !== "/nope-404") blank.push({ route, round: r, why: "blank" });
      if (info.crash) blank.push({ route, round: r, why: "error-boundary" });
    }
    // client-side navigation churn via sidebar links (no full reload)
    cur = "spa-nav";
    const hrefs = await page.$$eval("a[href^='/']", (as) => [...new Set(as.map((a) => a.getAttribute("href")))].filter((h) => !h.startsWith("/auth")).slice(0, 14));
    for (let k = 0; k < 3; k++) for (const h of hrefs) {
      cur = "spa:" + h;
      await page.locator(`a[href="${h}"]`).first().click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(120);
    }
    for (let k = 0; k < 6; k++) { await page.goBack().catch(() => {}); await page.waitForTimeout(80); await page.goForward().catch(() => {}); await page.waitForTimeout(80); }
    const heap = await page.evaluate(() => { window.gc && window.gc(); return Math.round(performance.memory.usedJSHeapSize / 1e5) / 10; });
    heaps.push(heap);
    const info = await page.evaluate(() => ({ len: (document.body.innerText || "").trim().length, crash: /Something went wrong|Try again/i.test(document.body.innerText || "") }));
    if (info.len < 15 || info.crash) blank.push({ route: "after-spa-churn", round: r, why: info.crash ? "error-boundary" : "blank" });
  }
  // ---- fault injection: the DB connection is closed under the running app (memory pressure /
  // engine reset). The app must recover by itself: no Refresh, no restart.
  cur = "fault:db-close";
  await page.goto(BASE + "/products"); await page.waitForTimeout(500);
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); db.close(); });
  await page.waitForTimeout(2500);
  await page.goto(BASE + "/stock?tab=documents", { waitUntil: "domcontentloaded" }).catch(() => {});
  await page.evaluate(() => history.back()).catch(() => {});
  await page.waitForTimeout(800);
  const reopened = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); try { return { open: db.isOpen(), n: await db.products.count() }; } catch (e) { return { err: e.name }; } });
  console.log("after forced db.close():", JSON.stringify(reopened));
  if (!reopened.open || reopened.n !== 300) blank.push({ route: "fault:db-close", why: "db did not recover " + JSON.stringify(reopened) });
  await page.goto(BASE + "/products"); await page.waitForTimeout(800);
  const t1 = await page.evaluate(() => (document.body.innerText || "").includes("P1"));
  if (!t1) blank.push({ route: "fault:db-close", why: "products page empty after recovery" });

  // ---- fault injection: another window upgrades the schema (versionchange). The running window must reload itself.
  cur = "fault:versionchange";
  const other = await ctx.newPage();
  await other.goto(BASE + "/");
  const upg = other.evaluate(() => new Promise((res) => { const q = indexedDB.open("DistribDB", 999); q.onblocked = () => res("blocked"); q.onsuccess = () => { q.result.close(); res("upgraded"); }; q.onerror = () => res("error"); }));
  const r = await Promise.race([upg, new Promise((r) => setTimeout(() => r("timeout"), 8000))]);
  console.log("other window upgrade result:", r);
  await other.close();
  await page.waitForTimeout(1500);
  const alive = await page.evaluate(() => (document.body.innerText || "").trim().length);
  console.log("main window text length after foreign upgrade:", alive);

  const mem = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : -1);
  const errLog = await page.evaluate(() => JSON.parse(localStorage.getItem("trackit-error-log") || "[]"));
  const uniq = {}; issues.forEach((i) => { const k = i.kind + "|" + i.msg; (uniq[k] = uniq[k] || { ...i, n: 0 }).n++; });
  console.log("heap MB after GC per round:", heaps.join(", "));
  console.log("rounds", ROUNDS, "routes", ROUTES.length, "heapMB", mem);
  console.log("BLANK/CRASH:", JSON.stringify(blank));
  console.log("ISSUES:", JSON.stringify(Object.values(uniq), null, 1));
  console.log("APP ERROR LOG:", JSON.stringify(errLog.slice(-15)));
  await b.close(); process.exit(blank.length || issues.length ? 1 : 0);
})();
