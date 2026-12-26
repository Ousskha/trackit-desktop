// Per-page reports: statements, performance, cash, movements + buttons on every page. BASE=... node e2e/pagereports.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  const R = await page.evaluate(async () => {
    const { db, ensureSettings } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 3, purchaseSeq: 1, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c1 = await db.customers.add({ name: "C1", createdAt: 1 }), sp = await db.suppliers.add({ name: "S1", createdAt: 1 });
    const pa = await db.products.add({ name: "PA", category: "X", stock: 50, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
    const now = Date.now();
    // sale: 10 x 10 = 100, discount 20 -> total 80, profit 40-20 = 20; paid 30 at counter (cash) + later debt payment 10 (transfer) => paid 40, remaining 40
    const sid = await db.sales.add({ customerId: c1, customerName: "C1", date: now, items: [{ productId: pa, productName: "PA", quantity: 10, unitPurchasePrice: 6, priceType: "normal", priceBasis: "last", margin: 4, unitSellPrice: 10, lineTotal: 100, lineProfit: 40 }], subtotal: 100, discount: 20, total: 80, paid: 40, remaining: 40, profit: 20, invoiceNumber: "S-000001", paymentMethod: "cash" });
    await db.payments.add({ type: "customer", refType: "sale", refId: sid, amount: 10, date: now, invoiceNumber: "R-000001", refInvoiceNumber: "S-000001", partyName: "C1", paymentMethod: "transfer", kind: "payment" });
    const pid = await db.purchases.add({ productId: pa, supplierId: sp, quantity: 10, unitPrice: 6, total: 60, paid: 20, date: now, groupId: now, invoiceNumber: "P-000001", paymentMethod: "cash", remaining: 40 });
    await db.expenses.add({ description: "Rent", amount: 15, category: "Rent", date: now, paymentMethod: "cash" });
    await db.movements.add({ productId: pa, productName: "PA", type: "stock_in", quantity: 10, stockBefore: 40, stockAfter: 50, date: now, reference: "P-000001" });
    const ops = await import("/src/lib/stock-ops.ts");
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: now, lines: [{ productId: pa, quantity: 2, condition: "resalable" }], ref: { type: "sale", id: sid } });
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "supplier_return", date: now, lines: [{ productId: pa, quantity: 1 }], party: { type: "supplier", id: sp, name: "S1" } });
    const rep = await import("/src/lib/reports-filtered.ts"); const prev = await import("/src/lib/invoice-preview.ts");
    const s = await ensureSettings(); const out = {}; let last = "";
    prev.onInvoicePreview((p) => { const d = document.createElement("div"); d.innerHTML = p.html; last = d.textContent.replace(/\s+/g, " "); });
    for (const [k, kind, f] of [["stC", "statement", { customerId: c1 }], ["stS", "statement", { supplierId: sp }], ["perf", "performance", {}], ["cash", "cash", {}], ["mov", "movements", {}], ["movFilt", "movements", { category: "Nope" }], ["sperf", "stockperf", {}], ["rets", "returns", {}], ["retsC", "returns", { customerId: c1 }], ["retsNone", "returns", { productId: -1 }]]) { await rep.showFilteredReport(s, "en", kind, f); out[k] = last; }
    try { await rep.showFilteredReport(s, "en", "statement", {}); out.stNone = "no-throw"; } catch (e) { out.stNone = "throws:" + e.message; }
    return out;
  });
  const has = (k, ...xs) => xs.every((x) => R[k].includes(x));
  ok(has("stC", "Account statement", "C1", "S-000001", "80.00", "56.00", "24.00", "R-000001", "Return credits"), "customer statement: invoice 80, paid 40 + return credit 16 = 56, balance 24, receipt R-000001");
  ok(has("stS", "S1", "P-000001", "60.00", "26.00", "34.00", "SD-"), "supplier statement: 60 / paid 20 + return credit 6 = 26 / balance 34, return document listed");
  ok(has("perf", "X", "PA", "80.00", "20.00"), "performance: revenue 80 and profit 20 net of discount");
  console.log("CASH:", R.cash.slice(R.cash.indexOf("Payments & cash"))); ok(has("cash", "40.00", "35.00", "30.00", "10.00"), "cash summary: counter 30 + debt payment 10 in; purchase 20 + expense 15 out (payment not double counted)");
  ok(has("mov", "Stock in", "P-000001"), "stock movements report lists the movement");
  ok(!R.movFilt.includes("stock_in"), "movements filtered by category");
  ok(has("stC", "Returns", "SD-", "S-000001") , "customer statement lists the return document");
  ok(has("sperf", "PA", "Sold", "Current stock"), "stock performance report (independent)");
  ok(has("rets", "Customer returns", "Supplier returns", "SD-"), "returns report lists customer and supplier returns");
  ok(has("retsC", "Customer returns") && !R.retsC.includes("Supplier returns SD"), "returns report filtered by customer");
  ok(R.retsNone.includes("No data"), "returns report with non-matching product is empty");
  ok(R.stNone.startsWith("throws"), "statement without party is refused");
  for (const [route, tid] of [["/history", "page-report-sales"], ["/expenses", "page-report-expenses"], ["/debts", "page-report-debts"], ["/", "page-report-cash"], ["/catalog?tab=products", "page-report-performance"]]) {
    await page.goto(BASE + route); await page.waitForTimeout(1200);
    const n = await page.getByTestId(tid).count();
    ok(n === 1, `${route}: report button present`);
    if (n) { await page.getByTestId(tid).click(); await page.waitForTimeout(400); ok(await page.getByTestId("run-filtered").count() === 1, `${route}: report dialog opens with filters`); await page.keyboard.press("Escape"); }
  }
  for (const [route, type] of [["/customers", "customer"], ["/suppliers", "supplier"]]) {
    await page.goto(BASE + route); await page.waitForTimeout(1200);
    const btn = page.locator(`[data-testid^="statement-${type}-"]`).first();
    ok(await btn.count() === 1, `${route}: direct statement button on the ${type} card`);
    await btn.click(); await page.waitForTimeout(400);
    ok(await page.getByTestId("run-filtered").count() === 1 && await page.getByText(/Custom|مخصص|Personnalis/).count() > 0, `${route}: statement dialog has date filters`);
    await page.getByTestId("run-filtered").click(); await page.waitForTimeout(1200);
    ok((await page.locator("body").innerText()).includes("Account statement"), `${route}: statement opens in the preview (print / PDF / share)`);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  }
  await page.goto(BASE + "/history?tab=purchases"); await page.waitForTimeout(1000);
  ok(await page.getByTestId("page-report-purchases").count() === 1, "/history purchases tab: purchases report button");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); if (fail) { for (const k of ["stC","stS","retsNone"]) console.log(k, R[k].slice(R[k].indexOf("Filters"))) };
  await b.close(); process.exit(fail ? 1 : 0);
})();
