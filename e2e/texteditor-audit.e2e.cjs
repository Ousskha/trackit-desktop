// Audit: expanded text editor on EVERY text field found on every page/dialog, in ar/fr/en. BASE=... node e2e/texteditor-audit.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const bad = []; const ok = (c, m) => { c ? pass++ : (fail++, bad.push(m)); if (!c) console.log("FAIL " + m); };
const ROUTES = ["/sales", "/purchases", "/history", "/catalog?tab=products", "/catalog?tab=categories", "/stock", "/customers", "/suppliers", "/debts", "/expenses", "/profits", "/activity", "/catalogue-pdf", "/"];
const OPENERS = [
  ["/catalog?tab=products", /New product/i], ["/catalog?tab=categories", /New category/i], ["/customers", /^Add|New customer|Add customer/i], ["/suppliers", /^Add|New supplier|Add supplier/i], ["/expenses", /New expense/i], ["/stock", /Add stock|New stock|Stock in/i],
];
const SEL = 'input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="tel"], input[type="url"], textarea';
let totalFields = 0;
async function audit(page, tag, scoped) {
  const SC = scoped ? page.locator('[role="dialog"]') : page;
  // fields currently visible and enabled, not the editor itself
  const n = await SC.locator(SEL).evaluateAll((els) => els.map((e, i) => (!e.disabled && !e.readOnly && !e.hasAttribute("data-no-vk") && e.getClientRects().length > 0 ? i : -1)).filter((i) => i >= 0));
  for (const idx of n.slice(0, 12)) {
    const f = SC.locator(SEL).nth(idx);
    const label = await f.evaluate((e) => (e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.name || e.tagName).slice(0, 30)).catch(() => "?");
    const name = `${tag} field "${label}"`;
    try {
      await f.scrollIntoViewIfNeeded({ timeout: 1500 });
      const before = await f.inputValue();
      await f.click({ timeout: 2000 });
      const open = page.getByTestId("text-editor-open");
      await open.waitFor({ timeout: 2000 });
      await open.click();
      const area = page.getByTestId("text-editor-area"); await area.waitFor({ timeout: 2000 });
      ok((await area.inputValue()) === before, `${name}: existing text shown in popup`);
      // cancel leaves the field untouched
      await area.fill("CANCELLED-TEXT"); await page.getByTestId("text-editor-cancel").click();
      ok((await f.inputValue()) === before, `${name}: Cancel keeps the original value`);
      await f.click(); await open.click(); await area.waitFor();
      const long = "x".repeat(300) + " مرحبا";
      const isMulti = await f.evaluate((e) => e.tagName === "TEXTAREA");
      const maxLen = await f.evaluate((e) => e.maxLength);
      await area.fill(long); await page.getByTestId("text-editor-apply").click();
      const after = await f.inputValue();
      ok(after.length > 100 && (maxLen > 0 ? after.length <= maxLen : after === long), `${name}: long text applied to the SAME field (${after.length} chars)`);
      totalFields++;
      await f.fill(before).catch(() => {});
    } catch (e) { ok(false, `${name}: ${String(e.message).split("\n")[0]}`); await page.keyboard.press("Escape").catch(() => {}); }
  }
}
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  let submitted = 0; page.on("dialog", () => {});
  for (const language of ["ar", "fr", "en"]) {
    await page.goto(BASE + "/");
    await page.evaluate(async (language) => {
      const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
      await db.settings.add({ companyName: "Co", currency: "DH", language, saleSeq: 1, purchaseSeq: 1, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
      const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
      sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
      await db.customers.add({ name: "Cust", phone: "0600", createdAt: 1 }); await db.suppliers.add({ name: "Supp", createdAt: 1 });
      await db.categories.add({ name: "Cat", createdAt: 1 });
      await db.products.add({ name: "Widget", category: "Cat", stock: 5, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
      await db.expenses.add({ description: "Rent", amount: 5, category: "Rent", date: Date.now() });
    }, language);
    for (const r of ROUTES) {
      await page.goto(BASE + r); await page.waitForTimeout(900);
      if (r === "/sales" || r === "/purchases") { await page.getByText("Widget").first().click().catch(() => {}); await page.waitForTimeout(200); }
      await audit(page, `[${language} ${r}]`);
    }
    for (const [r, re] of OPENERS) {
      await page.goto(BASE + r); await page.waitForTimeout(800);
      const btn = page.getByRole("button", { name: re }).first();
      if (await btn.count() === 0) continue;
      await btn.click().catch(() => {}); await page.waitForTimeout(500);
      if (await page.locator('[role="dialog"]').count() === 0) continue;
      await audit(page, `[${language} dialog ${r}]`, true);
      await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    }
    // settings window
    await page.goto(BASE + "/"); await page.waitForTimeout(600);
    await page.locator("header button:has(svg.lucide-settings)").first().click().catch(() => {}); await page.waitForTimeout(600);
    if (await page.locator('[role="dialog"]').count()) await audit(page, `[${language} settings]`, true);
  }
  // no accidental submission: Enter in the editor of a form field must not save the dialog
  await page.goto(BASE + "/catalog?tab=categories"); await page.waitForTimeout(800);
  const before = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.categories.count()));
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); localStorage.setItem("vf_lang", "en"); });
  await page.getByRole("button", { name: /New category/i }).first().click(); await page.waitForTimeout(400);
  const f = page.locator('[role="dialog"] input[type="text"], [role="dialog"] input:not([type])').first(); await f.click();
  await page.getByTestId("text-editor-open").click(); const area = page.getByTestId("text-editor-area");
  await area.fill("Temp name"); await area.press("Enter"); await area.press("Enter"); await page.waitForTimeout(300);
  const stillOpen = await page.locator('[role="dialog"]').count() > 0 && await area.count() === 1;
  const after = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.categories.count()));
  ok(stillOpen && after === before, "Enter inside the popup neither submits the form nor closes the dialog");
  await page.getByTestId("text-editor-apply").click(); await page.waitForTimeout(200);
  ok((await f.inputValue()) === "Temp name", "Apply after Enter keeps typed text (no loss)");
  // maxLength respected
  await f.evaluate((e) => { e.maxLength = 5; }); await f.click(); await page.getByTestId("text-editor-open").click();
  await area.fill("abcdefghij"); const v = await area.inputValue();
  ok(v.length === 5, "popup enforces the field's maxLength (5): " + v);
  await page.getByTestId("text-editor-apply").click();
  console.log(`fields audited: ${totalFields}`);
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
