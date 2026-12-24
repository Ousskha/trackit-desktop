// Real Debts screen: partial payment (customer + supplier), receipt, invariants, statement, history. BASE=... node e2e/debts.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const snap = (page) => page.evaluate(async () => {
  const { db } = await import("/src/lib/db.ts");
  return { sales: await db.sales.toArray(), purchases: await db.purchases.toArray(), payments: await db.payments.toArray(), movements: await db.movements.count(), stockdocs: await db.stockDocs.count(), settings: (await db.settings.toArray())[0] };
});
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 1, purchaseSeq: 1, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c = await db.customers.add({ name: "Cust Debt", createdAt: 1 }), sp = await db.suppliers.add({ name: "Supp Debt", createdAt: 1 });
    const P = await db.products.add({ name: "Widget", category: "X", stock: 50, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
    const now = Date.now();
    await db.sales.add({ customerId: c, customerName: "Cust Debt", date: now, items: [{ productId: P, productName: "Widget", quantity: 8, unitPurchasePrice: 6, priceType: "normal", priceBasis: "last", margin: 4, unitSellPrice: 10, lineTotal: 80, lineProfit: 32 }], total: 80, paid: 40, remaining: 40, profit: 32, invoiceNumber: "S-000001", paymentMethod: "cash" });
    await db.purchases.add({ productId: P, supplierId: sp, quantity: 10, unitPrice: 6, total: 60, paid: 20, date: now, groupId: now, invoiceNumber: "P-000001", paymentMethod: "cash", remaining: 40 });
  });
  const before = await snap(page);
  // ---------- customer debt ----------
  await page.goto(BASE + "/debts"); await page.waitForTimeout(1500);
  ok((await page.locator("body").innerText()).includes("S-000001"), "Debts screen lists the customer's open invoice S-000001");
  await page.getByRole("button", { name: "Collect" }).first().click();
  const amount = page.locator('[role="dialog"] input[type="number"]'); await amount.waitFor({ timeout: 4000 });
  await amount.fill("15");
  await page.locator('[role="dialog"] button', { hasText: /^Transfer$/ }).click();
  let preview = ""; // receipt opens in the preview host
  await page.locator('[role="dialog"] button', { hasText: /Issue/ }).dblclick().catch(() => {}); // double click must not duplicate
  await page.waitForTimeout(1800);
  preview = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const a1 = await snap(page);
  ok(a1.payments.length === 1, "exactly ONE payment record after (double-)clicking Issue");
  const pay = a1.payments[0] || {};
  ok(pay.amount === 15 && pay.paymentMethod === "transfer" && pay.type === "customer" && !pay.kind || pay.kind === "payment", `payment 15 by transfer saved (${pay.invoiceNumber})`);
  ok(/^R-\d{6}$/.test(pay.invoiceNumber || ""), "independent receipt number issued: " + pay.invoiceNumber);
  ok(a1.sales.length === 1 && a1.purchases.length === 1, "no new sale / purchase rows created by the payment");
  const s0 = before.sales[0], s1 = a1.sales[0];
  ok(JSON.stringify(s0.items) === JSON.stringify(s1.items) && s0.total === s1.total && s0.invoiceNumber === s1.invoiceNumber && s0.date === s1.date, "original invoice unchanged (items, total, number, date)");
  ok(s1.paid === 55 && s1.remaining === 25, `remaining debt 25 (paid 55): ${s1.paid}/${s1.remaining}`);
  ok(a1.movements === before.movements && a1.stockdocs === before.stockdocs, "payment created no stock movement / document");
  ok(/R-000001/.test(preview) || /Receipt|Reçu|سند|وصل/i.test(preview), "receipt document opened in preview");
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  // overpayment refused
  await page.getByRole("button", { name: "Collect" }).first().click();
  await amount.fill("999"); await page.locator('[role="dialog"] button', { hasText: /^Confirm$/ }).click(); await page.waitForTimeout(500);
  ok((await snap(page)).payments.length === 1, "payment above the remaining debt is refused");
  await page.keyboard.press("Escape");
  // history inside the invoice details
  await page.getByRole("button", { name: /View original invoice/i }).first().click(); await page.waitForTimeout(700);
  const det = (await page.locator('[role="dialog"]').innerText()).replace(/\s+/g, " ");
  ok(det.includes("R-000001") && det.includes("15.00"), "payment history in the invoice shows R-000001 / 15.00");
  ok(det.includes("25.00"), "invoice details show remaining 25.00");
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  // ---------- supplier debt ----------
  await page.goto(BASE + "/debts?tab=suppliers"); await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Pay", exact: true }).first().click();
  await amount.waitFor({ timeout: 4000 }); await amount.fill("10");
  await page.locator('[role="dialog"] button', { hasText: /^Cheque$/ }).click();
  await page.locator('[role="dialog"] button', { hasText: /^Confirm$/ }).dblclick().catch(() => {}); await page.waitForTimeout(1200);
  const a2 = await snap(page);
  ok(a2.payments.length === 2, "supplier payment: exactly one more payment record");
  const sp = a2.payments.find((p) => p.type === "supplier") || {};
  ok(sp.amount === 10 && sp.paymentMethod === "cheque" && /^R-\d{6}$/.test(sp.invoiceNumber || ""), `supplier payment 10 by cheque, receipt ${sp.invoiceNumber}`);
  const pu0 = before.purchases[0], pu1 = a2.purchases[0];
  ok(pu1.total === 60 && pu1.quantity === 10 && pu1.unitPrice === 6 && pu1.invoiceNumber === pu0.invoiceNumber, "original purchase invoice unchanged");
  ok(pu1.paid === 30 && pu1.remaining === 30, `supplier remaining 30 (paid 30): ${pu1.paid}/${pu1.remaining}`);
  ok(a2.movements === before.movements, "supplier payment created no stock movement");
  // ---------- statements ----------
  const st = await page.evaluate(async () => {
    const { db, ensureSettings } = await import("/src/lib/db.ts"); const rep = await import("/src/lib/reports-filtered.ts"); const prev = await import("/src/lib/invoice-preview.ts");
    const c = (await db.customers.toArray())[0], sp = (await db.suppliers.toArray())[0]; const s = await ensureSettings(); const out = {};
    let last = ""; prev.onInvoicePreview((p) => { const d = document.createElement("div"); d.innerHTML = p.html; last = d.textContent.replace(/\s+/g, " "); });
    await rep.showFilteredReport(s, "en", "statement", { customerId: c.id }); out.c = last;
    await rep.showFilteredReport(s, "en", "statement", { supplierId: sp.id }); out.s = last;
    return out;
  });
  ok(/80\.00/.test(st.c) && /55\.00/.test(st.c) && /25\.00/.test(st.c) && /R-000001/.test(st.c) && /15\.00/.test(st.c), "customer statement: invoiced 80, received 55, balance 25, receipt R-000001 for 15");
  ok(/60\.00/.test(st.s) && /30\.00/.test(st.s) && /10\.00/.test(st.s), "supplier statement: invoiced 60, paid 30, balance 30, payment 10");
  // payments are not income
  const fin = await page.evaluate(async () => (await import("/src/lib/finance.ts")).periodFinance(0, 8.64e15));
  ok(fin.revenue === 80, "payments are NOT counted as sales (revenue stays 80)");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
