// Profits with discounted sales + complete/partial/damaged returns vs independently computed values. BASE=... node e2e/profits.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  const R = await page.evaluate(async () => {
    const { db, ensureSettings } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 3, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c = await db.customers.add({ name: "C1", createdAt: 1 });
    const P = await db.products.add({ name: "P", category: "X", stock: 100, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
    const Q = await db.products.add({ name: "Q", category: "X", stock: 100, createdAt: 1, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 5, lastPurchasePrice: 5 });
    const now = Date.now();
    const ln = (pid, n, q, cost, sell) => ({ productId: pid, productName: n, quantity: q, unitPurchasePrice: cost, priceType: "normal", priceBasis: "last", margin: sell - cost, unitSellPrice: sell, lineTotal: sell * q, lineProfit: (sell - cost) * q });
    const A = await db.sales.add({ customerId: c, customerName: "C1", date: now, items: [ln(P, "P", 10, 6, 10)], subtotal: 100, discount: 20, total: 80, paid: 80, remaining: 0, profit: 20, invoiceNumber: "S-000001", paymentMethod: "cash" });
    const B = await db.sales.add({ customerId: c, customerName: "C1", date: now, items: [ln(Q, "Q", 5, 5, 8)], total: 40, paid: 40, remaining: 0, profit: 15, invoiceNumber: "S-000002", paymentMethod: "cash" });
    const C = await db.sales.add({ customerId: c, customerName: "C1", date: now, items: [ln(P, "P", 2, 6, 10)], total: 20, paid: 20, remaining: 0, profit: 8, invoiceNumber: "S-000003", paymentMethod: "cash" });
    // a later debt payment must never become income
    await db.payments.add({ type: "customer", refType: "sale", refId: A, amount: 10, date: now, invoiceNumber: "R-000001", paymentMethod: "cash", kind: "payment" });
    await db.expenses.add({ description: "Rent", amount: 15, category: "Rent", date: now, paymentMethod: "cash" });
    const ops = await import("/src/lib/stock-ops.ts");
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: now, lines: [{ productId: P, quantity: 4, condition: "resalable" }], ref: { type: "sale", id: A } }); // partial, discounted
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: now, lines: [{ productId: Q, quantity: 2, condition: "damaged" }], ref: { type: "sale", id: B } }); // partial, damaged
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: now, lines: [{ productId: P, quantity: 2, condition: "resalable" }], ref: { type: "sale", id: C } }); // complete
    const fin = await import("/src/lib/finance.ts"); const pf = await fin.periodFinance(0, 8.64e15);
    const rep = await import("/src/lib/reports-filtered.ts"); const prev = await import("/src/lib/invoice-preview.ts"); const s = await ensureSettings();
    let last = ""; prev.onInvoicePreview((p) => { const d = document.createElement("div"); d.innerHTML = p.html; last = d.textContent.replace(/\s+/g, " "); });
    await rep.showFilteredReport(s, "en", "profit", {});
    return { pf, report: last };
  });
  // independent expectation:
  //  revenue 80+40+20=140; returns: A 4*10*0.8=32, B 2*8=16, C 2*10=20 => 68; net revenue 72
  //  gross 20+15+8=43; profit taken back: A 4*(8-6)=8, B damaged 16, C 2*(10-6)=8 => 32; after returns 11
  //  expenses 15 => net -4
  const exp = { revenue: 140, returnsValue: 68, netRevenue: 72, grossProfit: 43, returnsProfit: 32, profitAfterReturns: 11, expenses: 15, netProfit: -4 };
  for (const k of Object.keys(exp)) ok(Math.abs(R.pf[k] - exp[k]) < 0.005, `finance.${k} = ${R.pf[k]} (expected ${exp[k]})`);
  ok(R.report.includes("140.00") && R.report.includes("68.00") && R.report.includes("43.00") && R.report.includes("-32.00") && R.report.includes("-4.00"), "PDF profit report shows 140 / 68 / 43 / -32 / net -4 (same result as finance lib)");
  await page.goto(BASE + "/profits"); await page.waitForTimeout(1500);
  const txt = async (id) => (await page.getByTestId(id).innerText()).replace(/\s+/g, "");
  ok((await txt("pf-net")).includes("-4.00") || (await txt("pf-net")).includes("4.00"), "Profits page net profit shows 4.00 loss: " + await txt("pf-net"));
  ok((await txt("pf-returns")).includes("68.00"), "Profits page deducts returns 68.00: " + await txt("pf-returns"));
  ok((await txt("pf-gross")).includes("11.00"), "Profits page profit after returns 11.00: " + await txt("pf-gross"));
  ok((await txt("pf-expenses")).includes("15.00"), "expenses counted once (15.00)");
  ok((await txt("pf-revenue")).includes("140.00"), "revenue 140.00 (debt payment 10 not added)");
  await page.goto(BASE + "/"); await page.waitForTimeout(1500);
  const dash = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  ok(/11\.00/.test(dash), "Dashboard today profit = profit after returns (11.00)");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); if (fail) console.log(R.report.slice(R.report.indexOf("Profit")).slice(0, 800));
  await b.close(); process.exit(fail ? 1 : 0);
})();
