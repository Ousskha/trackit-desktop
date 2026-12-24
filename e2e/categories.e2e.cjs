// Category navigation parity: Sales and Purchases. BASE=... node e2e/categories.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    await db.categories.add({ name: "Drinks", createdAt: 1 }); await db.categories.add({ name: "Snacks", createdAt: 2 }); await db.categories.add({ name: "Empty", createdAt: 3 });
    const mk = (name, category) => db.products.add({ name, category, stock: 10, createdAt: 1, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 3, lastPurchasePrice: 3 });
    await mk("Cola", "Drinks"); await mk("Cola Zero", "Drinks"); await mk("Juice", "Drinks"); await mk("Chips", "Snacks"); await mk("Cola Gum", "Snacks"); await mk("Loose Item", undefined);
  });
  for (const [route, name] of [["/sales", "Sales"], ["/purchases", "Purchases"]]) {
    await page.goto(BASE + route); await page.waitForTimeout(1500);
    const tag = `[${name}]`;
    const chip = (re) => page.getByRole("button", { name: re });
    const tiles = async () => (await page.locator("body").innerText());
    ok(await chip(/^All products · 6/).count() > 0, `${tag} "All products" chip with count 6`);
    ok(await chip(/^Drinks · 3/).count() > 0 && await chip(/^Snacks · 2/).count() > 0, `${tag} category chips with product counts (Drinks 3, Snacks 2)`);
    ok(await chip(/^Uncategorized · 1/).count() > 0, `${tag} "Uncategorized" chip with count 1`);
    await chip(/^Drinks/).click(); await page.waitForTimeout(300);
    let t = await tiles();
    ok(t.includes("Juice") && t.includes("Cola Zero") && !t.includes("Chips") && !t.includes("Loose Item"), `${tag} switching to Drinks filters the products`);
    await chip(/^Snacks/).click(); await page.waitForTimeout(300);
    t = await tiles(); ok(t.includes("Chips") && !t.includes("Juice"), `${tag} switching to Snacks`);
    await chip(/^Uncategorized/).click(); await page.waitForTimeout(300);
    t = await tiles(); ok(t.includes("Loose Item") && !t.includes("Chips") && !t.includes("Juice"), `${tag} uncategorized products reachable`);
    await chip(/^Empty/).click().catch(() => {}); await page.waitForTimeout(300);
    // search inside a category and combined with category
    await chip(/^All products/).click(); await page.waitForTimeout(200);
    const search = page.locator("input").first(); await search.fill("cola"); await page.waitForTimeout(400);
    t = await tiles(); ok(t.includes("Cola Zero") && t.includes("Cola Gum") && !t.includes("Juice"), `${tag} search across all categories`);
    await chip(/^Snacks/).click(); await page.waitForTimeout(300);
    t = await tiles(); ok(t.includes("Cola Gum") && !t.includes("Cola Zero") && !t.includes("Chips"), `${tag} search combined with category (Snacks + "cola" → Cola Gum only)`);
    await chip(/^Drinks/).click(); await page.waitForTimeout(300);
    t = await tiles(); ok(t.includes("Cola Zero") && !t.includes("Cola Gum"), `${tag} switching category keeps the search term`);
    // add products from different categories to the cart
    await search.fill(""); await page.waitForTimeout(300);
    await chip(/^Drinks/).click(); await page.waitForTimeout(200); await page.getByText("Juice", { exact: true }).first().click();
    await chip(/^Snacks/).click(); await page.waitForTimeout(200); await page.getByText("Chips", { exact: true }).first().click();
    await chip(/^Uncategorized/).click(); await page.waitForTimeout(200); await page.getByText("Loose Item", { exact: true }).first().click();
    await page.waitForTimeout(400);
    const cart = (await page.locator("aside").last().innerText()).replace(/\s+/g, " ");
    ok(cart.includes("Juice") && cart.includes("Chips") && cart.includes("Loose Item"), `${tag} cart holds products added from 3 different categories`);
  }
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
