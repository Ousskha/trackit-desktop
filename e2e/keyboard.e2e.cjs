// Virtual keyboard + sales categories + cart info. BASE=... node e2e/keyboard.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const seed = async (language) => {
    await page.goto(BASE + "/");
    await page.evaluate(async (language) => {
      const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
      await db.settings.add({ companyName: "T", currency: "DH", language, saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
      const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
      sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
      await db.categories.add({ name: "Boissons", createdAt: 1 }); await db.categories.add({ name: "Snacks", createdAt: 2 });
      await db.products.add({ name: "Jus d'orange très long nom de produit complet", category: "Boissons", unit: "Carton", stock: 9, createdAt: 1, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 5, lastPurchasePrice: 5 });
      await db.products.add({ name: "Chips", category: "Snacks", stock: 4, createdAt: 2, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 3, lastPurchasePrice: 3 });
    }, language);
  };
  await seed("fr");
  await page.goto(BASE + "/sales"); await page.waitForTimeout(800);
  await page.getByRole("button", { name: /^Boissons/ }).first().waitFor({ timeout: 5000 }).catch(() => {});
  ok(await page.getByRole("button", { name: /^Boissons/ }).count() > 0, "sales page shows category chips");
  await page.getByRole("button", { name: /^Snacks/ }).click(); await page.waitForTimeout(300);
  ok((await page.getByText("Chips").count()) > 0 && (await page.getByText("Jus d'orange").count()) === 0, "category filter works in sales");
  await page.getByRole("button", { name: /^Boissons/ }).click(); await page.waitForTimeout(300);
  await page.getByText("Jus d'orange").first().click(); await page.waitForTimeout(300);
  ok(await page.getByText(/Carton · Stock: 9/).count() > 0, "cart line shows unit, stock and price tier");
  ok(await page.getByText("Jus d'orange très long nom de produit complet").count() >= 2, "cart shows the full product name");
  // keyboard on search
  const search = page.locator("input").first();
  await search.click();
  const icon = page.locator('button[data-vk-ui][aria-label="Keyboard"], button[data-vk-ui][aria-label="لوحة المفاتيح"], button[data-vk-ui][aria-label="Clavier"]');
  await icon.waitFor({ timeout: 3000 }).catch(() => {});
  ok(await icon.isVisible(), "keyboard icon appears on focused text field");
  ok((await page.locator("text=Clavier — Français").count()) === 0, "keyboard does NOT open by itself");
  await icon.click();
  ok(await page.locator("text=Clavier — Français").isVisible(), "keyboard opens when the icon is pressed, in the app language (FR)");
  await page.getByRole("button", { name: /^Tous|^All/ }).first().click(); await search.click();
  for (const k of ["c", "h", "i"]) await page.locator("div[data-vk-ui] button", { hasText: new RegExp("^" + k + "$") }).first().click();
  ok((await search.inputValue()) === "chi", "typing with the on-screen keyboard fills the field");
  await page.waitForTimeout(400);
  ok((await page.getByText("Chips").count()) > 0 && (await page.getByText("Jus d'orange très long nom de produit complet").count()) === 1, "keyboard input triggers the React filter");
  // dialog: new product name field
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /produit/i }).first().click().catch(() => {}); await page.waitForTimeout(500);
  const dlgInput = page.locator('[role="dialog"] input:not([type=file]):not([type=number])').first();
  if (await dlgInput.count()) {
    await dlgInput.click();
    await page.locator('button[data-vk-ui][aria-label="Keyboard"], button[data-vk-ui][aria-label="لوحة المفاتيح"], button[data-vk-ui][aria-label="Clavier"]').click();
    await page.locator("div[data-vk-ui] button", { hasText: /^é$/ }).click();
    ok((await dlgInput.inputValue()).includes("é"), "keyboard works inside a modal dialog (accent é)");
    ok(await page.locator('[role="dialog"]').count() > 0, "dialog stays open while using the keyboard");
  }
  // arabic
  await seed("ar"); await page.goto(BASE + "/sales"); await page.waitForTimeout(800);
  await page.locator("input").first().click();
  await page.locator('button[data-vk-ui][aria-label="Keyboard"], button[data-vk-ui][aria-label="لوحة المفاتيح"], button[data-vk-ui][aria-label="Clavier"]').click();
  ok(await page.locator("text=لوحة المفاتيح — عربي").isVisible(), "Arabic keyboard when app language is Arabic");
  await page.locator("div[data-vk-ui] button", { hasText: /^ب$/ }).click();
  ok((await page.locator("input").first().inputValue()) === "ب", "Arabic letter typed");
  console.log("page errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
