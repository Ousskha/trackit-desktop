// UI-driven Sales/Purchases workflows with discount. BASE=... node e2e/workflow.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    await db.customers.add({ name: "Cust One", createdAt: 1 }); await db.suppliers.add({ name: "Supp One", createdAt: 1 });
    await db.products.add({ name: "Widget", category: "X", stock: 20, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
  });
  await page.goto(BASE + "/sales"); await page.waitForTimeout(1500);
  await page.getByText("Widget").first().click();
  await page.getByText("Widget").first().click(); // 2 x 10 = 20 (+2nd click qty)
  await page.waitForTimeout(300);
  const sub = await page.getByTestId("sale-subtotal").count();
  await page.getByTestId("sale-discount").fill("5");
  await page.getByTestId("sale-note").fill("hello note");
  await page.waitForTimeout(200);
  const cartText = await page.locator("aside").last().innerText();
  ok(/Discount/.test(cartText) && /-?5\.00/.test(cartText), "cart shows discount row");
  ok(/15\.00/.test(cartText), "total = subtotal 20 - 5 = 15");
  // credit without customer must be refused
  await page.getByRole("button", { name: "On credit" }).click();
  await page.getByRole("button", { name: "Complete sale" }).click();
  await page.getByRole("button", { name: "No document" }).dblclick().catch(() => {});
  await page.waitForTimeout(800);
  let n = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.sales.count()));
  ok(n === 0, "credit sale without customer is refused (0 sales)");
  // choose customer, partial payment 5
  await page.evaluate(() => {});
  await page.locator("aside").last().getByText("Walk-in customer").first().click();
  await page.locator("[role=option]", { hasText: "Cust One" }).click();
  await page.getByRole("button", { name: "Part paid" }).click();
  await page.locator('aside').last().locator('input[type="number"]').last().fill("5");
  await page.getByRole("button", { name: "Complete sale" }).click();
  await page.getByRole("button", { name: "No document" }).dblclick().catch(() => {});
  await page.waitForTimeout(1200);
  const R = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts");
    const sales = await db.sales.toArray(); const p = (await db.products.toArray())[0];
    return { sales: sales.map((s) => ({ t: s.total, st: s.subtotal, d: s.discount, paid: s.paid, rem: s.remaining, cust: s.customerName, note: s.note, profit: s.profit })), stock: p.stock, mv: await db.movements.count() };
  });
  console.log(JSON.stringify(R));
  ok(R.sales.length === 1, "double-click on confirm creates exactly one sale");
  const s = R.sales[0] || {};
  ok(s.t === 15 && s.st === 20 && s.d === 5, "sale stores subtotal 20 / discount 5 / total 15");
  ok(s.paid === 5 && s.rem === 10 && s.cust === "Cust One", "partial payment 5, remaining 10 on customer");
  ok(s.note === "hello note", "note saved");
  ok(s.profit === 8 - 5 + 0 || s.profit === 3, "profit net of discount (2x4 - 5 = 3)");
  ok(R.stock === 18, "stock deducted by 2");
  // documents show the discount
  const docs = await page.evaluate(async () => {
    const { db, ensureSettings } = await import("/src/lib/db.ts"); const inv = await import("/src/lib/invoice.ts"); const prev = await import("/src/lib/invoice-preview.ts");
    const sale = (await db.sales.toArray())[0]; const st = await ensureSettings(); let txt = "";
    prev.onInvoicePreview((p) => { const d = document.createElement("div"); d.innerHTML = p.html; txt += d.textContent.replace(/\s+/g, " "); });
    inv.printSaleDoc(sale, st, "a4"); inv.printSaleDoc(sale, st, "ticket");
    return txt;
  });
  ok(/Discount/i.test(docs) && /5\.00/.test(docs), "A4 + ticket show the discount");
  // purchase with discount
  await page.goto(BASE + "/purchases"); await page.waitForTimeout(1500);
  await page.getByText("Widget").first().click();
  await page.waitForTimeout(300);
  await page.getByTestId("purchase-discount").fill("1");
  const ptxt = await page.locator("aside").last().innerText();
  ok(/Discount/.test(ptxt) && /Paid|paid/.test(ptxt) && /Remaining|remaining/i.test(ptxt), "purchase cart shows discount, paid and remaining");
  await page.locator("aside").last().getByText(/supplier/i).first().click();
  await page.locator("[role=option]", { hasText: "Supp One" }).click();
  await page.getByRole("button", { name: /record purchase/i }).click();
  await page.getByRole("button", { name: "No document" }).dblclick().catch(() => {});
  await page.waitForTimeout(1200);
  const P = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return { rows: (await db.purchases.toArray()).map((r) => ({ q: r.quantity, u: r.unitPrice, t: r.total, d: r.discount, paid: r.paid })), stock: (await db.products.toArray())[0].stock }; });
  console.log(JSON.stringify(P));
  ok(P.rows.length === 1 && P.rows[0].d === 1 && P.rows[0].t === P.rows[0].q * P.rows[0].u - 1, "purchase stored once with discount 1 and net total");
  ok(P.stock === 18 + P.rows[0]?.q, "purchase increased stock");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
