// Expanded text-editor popup (separate from the on-screen keyboard). BASE=... node e2e/texteditor.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  for (const language of ["en", "ar"]) {
    await page.goto(BASE + "/");
    await page.evaluate(async (language) => {
      const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
      await db.settings.add({ companyName: "T", currency: "DH", language, saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
      const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
      sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
      await db.products.add({ name: "Chips", category: "S", stock: 4, createdAt: 2, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 3, lastPurchasePrice: 3 });
    }, language);
    await page.goto(BASE + "/sales"); await page.waitForTimeout(1000);
    const tag = `[${language}]`;
    // search field
    const search = page.locator("input").first(); await search.click();
    const ed = page.getByTestId("text-editor-open"); await ed.waitFor({ timeout: 3000 }).catch(() => {});
    ok(await ed.isVisible(), `${tag} editor icon appears on a focused text field`);
    ok(await page.locator('button[data-vk-ui][aria-label="Keyboard"], button[data-vk-ui][aria-label="لوحة المفاتيح"], button[data-vk-ui][aria-label="Clavier"]').isVisible(), `${tag} keyboard icon still present (separate tool)`);
    ok(await page.getByTestId("text-editor-area").count() === 0, `${tag} editor does not open by itself`);
    await ed.click();
    const area = page.getByTestId("text-editor-area"); await area.waitFor({ timeout: 3000 });
    ok(await area.isVisible() && await page.locator("text=/Clavier|Keyboard —|لوحة المفاتيح —/").count() === 0, `${tag} editor opens alone (keyboard stays closed)`);
    await area.fill("Chips"); await page.getByTestId("text-editor-apply").click(); await page.waitForTimeout(400);
    ok((await search.inputValue()) === "Chips", `${tag} Apply writes the text back into the field`);
    ok(await page.getByTestId("text-editor-area").count() === 0, `${tag} editor closes after Apply`);
    // cancel
    await search.click(); await ed.click(); await page.getByTestId("text-editor-area").fill("zzz"); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    ok((await search.inputValue()) === "Chips" && await page.getByTestId("text-editor-area").count() === 0, `${tag} Escape cancels without changing the field`);
    // multi-line into a single-line input is flattened; ctrl+enter applies
    await search.click(); await ed.click(); await page.getByTestId("text-editor-area").fill("a\nb"); await page.keyboard.press("Control+Enter"); await page.waitForTimeout(200);
    ok((await search.inputValue()) === "a b", `${tag} Ctrl+Enter applies; line breaks flattened in one-line fields`);
    // inside a Radix dialog (new customer dialog)
    await page.getByRole("button", { name: /Add customer|Ajouter|إضافة زبون|UserPlus/i }).first().click().catch(async () => { await page.locator('button[aria-label]').filter({ has: page.locator("svg.lucide-user-plus") }).first().click(); });
    await page.waitForTimeout(500);
    const nameInput = page.locator('[role="dialog"] input[type="text"], [role="dialog"] input:not([type])').first(); await nameInput.click();
    await page.getByTestId("text-editor-open").click();
    const area2 = page.getByTestId("text-editor-area"); await area2.waitFor({ timeout: 3000 });
    await area2.click(); await area2.pressSequentially("Dialog Name");
    ok((await area2.inputValue()) === "Dialog Name", `${tag} typing works inside the popup while a Radix dialog is open (focus not stolen)`);
    await page.getByTestId("text-editor-apply").click(); await page.waitForTimeout(300);
    ok((await nameInput.inputValue()) === "Dialog Name" && await page.locator('[role="dialog"]').count() > 0, `${tag} Apply fills the dialog field and the dialog stays open`);
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  }
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
