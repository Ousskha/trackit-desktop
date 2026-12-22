// Catalogue manual management. BASE=... node e2e/catalogue-manage.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    for (const [n, c] of [["Alpha1", "Zeta"], ["Alpha2", "Zeta"], ["Beta1", "Beta"], ["Gamma1", "Gamma"]]) await db.products.add({ name: n, category: c, stock: 5, createdAt: Date.now(), marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 5, lastPurchasePrice: 5 });
  });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-head", { timeout: 40000 });
  const headings = () => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-head h2")].map((e) => e.textContent));
  const prodTexts = () => page.evaluate(() => document.querySelector("[data-testid=cat-preview]")?.textContent || "");
  ok(JSON.stringify(await headings()) === JSON.stringify(["Beta", "Gamma", "Zeta"]), "automatic order is alphabetical by default: " + JSON.stringify(await headings()));
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(500);
  // move Zeta (last) to first with the up arrows
  const sec = page.getByTestId("cat-sections");
  await sec.locator("div", { hasText: /^Zeta/ }).first().locator('button[aria-label="up"]').click();
  await sec.locator("div", { hasText: /^Zeta/ }).first().locator('button[aria-label="up"]').click();
  await page.waitForTimeout(400);
  ok(JSON.stringify(await headings()) === JSON.stringify(["Zeta", "Beta", "Gamma"]), "category manually moved to first: " + JSON.stringify(await headings()));
  // exclude Alpha1
  await page.getByTestId("cat-sections").locator("div", { hasText: /^Zeta/ }).first().click();
  await page.getByTestId("cat-products").locator("div", { hasText: "Alpha1" }).first().locator('input[type=checkbox]').uncheck();
  await page.waitForTimeout(400);
  const txt = await prodTexts();
  ok(!txt.includes("Alpha1") && txt.includes("Alpha2"), "product excluded from the catalogue");
  // move Alpha2 first/last: put Alpha2 after nothing -> test "last"
  // custom section
  await page.getByPlaceholder(/Nom de la section/).fill("Promo ★");
  await page.getByRole("button", { name: "Nouvelle section" }).click();
  await page.waitForTimeout(300);
  await page.getByTestId("cat-sections").locator("div", { hasText: /^Zeta/ }).first().click();
  const row = page.getByTestId("cat-products").locator("div", { hasText: "Alpha2" }).first();
  await row.locator('[role=combobox]').click(); await page.getByRole("option", { name: "Promo ★" }).click();
  await page.waitForTimeout(500);
  const hs = await headings();
  ok(hs.includes("Promo ★") && !hs.includes("Zeta"), "product moved into a custom section (Zeta now empty): " + JSON.stringify(hs));
  // persistence
  await page.waitForTimeout(700); await page.reload(); await page.waitForTimeout(1500);
  const hs2 = await headings();
  ok(JSON.stringify(hs2) === JSON.stringify(hs), "arrangement survives reload: " + JSON.stringify(hs2));
  const cat = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return (await db.products.toArray()).map((p) => p.name + ":" + p.category).join(","); });
  ok(cat.includes("Alpha2:Zeta"), "operational category of the product is untouched");
  // reset
  await page.getByTestId("cat-manage").click(); await page.getByRole("button", { name: /Revenir à l'ordre automatique/ }).click(); await page.waitForTimeout(500);
  ok(JSON.stringify(await headings()) === JSON.stringify(["Beta", "Gamma", "Zeta"]), "reset returns to automatic order");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
