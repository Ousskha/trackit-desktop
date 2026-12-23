// Filtered reports: totals/accounting. BASE=... node e2e/reports.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  const R = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 3, purchaseSeq: 1, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const c1 = await db.customers.add({ name: "C1", createdAt: 1 }), c2 = await db.customers.add({ name: "C2", createdAt: 1 }), sp = await db.suppliers.add({ name: "S1", createdAt: 1 });
    const pa = await db.products.add({ name: "PA", category: "X", stock: 50, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
    const pb = await db.products.add({ name: "PB", category: "Y", stock: 50, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6 });
    const line = (pid, name, q) => ({ productId: pid, productName: name, quantity: q, unitPurchasePrice: 6, priceType: "normal", priceBasis: "last", margin: 4, unitSellPrice: 10, lineTotal: 10 * q, lineProfit: 4 * q });
    const now = Date.now();
    const s1 = await db.sales.add({ customerId: c1, customerName: "C1", date: now, items: [line(pa, "PA", 10)], total: 100, paid: 100, profit: 40, invoiceNumber: "S-000001", paymentMethod: "cash" });
    const s2 = await db.sales.add({ customerId: c2, customerName: "C2", date: now, items: [line(pa, "PA", 5), line(pb, "PB", 5)], total: 100, paid: 30, profit: 40, invoiceNumber: "S-000002", paymentMethod: "transfer", remaining: 70 });
    await db.purchases.add({ productId: pa, supplierId: sp, quantity: 10, unitPrice: 6, total: 60, paid: 20, date: now, groupId: now, invoiceNumber: "P-000001", paymentMethod: "cash", remaining: 40 });
    await db.expenses.add({ description: "Rent", amount: 15, category: "Rent", date: now, paymentMethod: "cash" });
    // real return: 3 x PA from sale 1 (resalable) and 2 x PB damaged from sale 2
    const ops = await import("/src/lib/stock-ops.ts");
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: now, lines: [{ productId: pa, quantity: 3, condition: "resalable" }], ref: { type: "sale", id: s1 } });
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: now, lines: [{ productId: pb, quantity: 2, condition: "damaged" }], ref: { type: "sale", id: s2 } });
    const rep = await import("/src/lib/reports-filtered.ts"); const prev = await import("/src/lib/invoice-preview.ts"); const { ensureSettings } = await import("/src/lib/db.ts");
    const s = await ensureSettings(); const out = {};
    let last = ""; prev.onInvoicePreview((p) => { const d = document.createElement("div"); d.innerHTML = p.html; last = d.textContent.replace(/\s+/g, " "); });
    for (const [k, f] of [["sales", {}], ["sales_c1", { customerId: c1 }], ["sales_unpaid", { status: "unpaid" }], ["sales_partial", { status: "partial" }], ["sales_prodPB", { productId: pb }], ["sales_catX", { category: "X" }], ["sales_transfer", { paymentMethod: "transfer" }], ["purchases", {}], ["expenses", {}], ["debts", {}], ["profit", {}], ["parties", {}]]) {
      await rep.showFilteredReport(s, "en", k.split("_")[0], f); out[k] = last;
    }
    return out;
  });
  const has = (k, ...xs) => xs.every((x) => R[k].includes(x));
  ok(has("sales", "S-000001", "S-000002", "200.00"), "sales: both invoices, total 200.00");
  ok(has("sales_c1", "S-000001") && !R.sales_c1.includes("S-000002"), "sales filtered by customer");
  ok(has("sales_partial", "S-000002") && !R.sales_partial.includes("S-000001"), "sales filtered by status partial");
  ok(has("sales_prodPB", "S-000002", "50.00") && !R.sales_prodPB.includes("S-000001"), "sales filtered by product: only matching lines (50.00)");
  ok(has("sales_catX", "S-000001", "S-000002", "150.00"), "sales filtered by category X: lines total 150.00");
  ok(has("sales_transfer", "S-000002") && !R.sales_transfer.includes("S-000001"), "sales filtered by payment method");
  ok(has("purchases", "P-000001", "60.00", "20.00", "40.00"), "purchases totals 60 / paid 20 / remaining 40");
  ok(has("expenses", "Rent", "15.00"), "expenses report");
  // debts: S-000002 had remaining 70, return credit of 2*10=20 applied => 50 ; S-000001 was fully paid (return paid-out in cash)
  ok(has("debts", "S-000002", "50.00") && !R.debts.includes("S-000001"), "debts: return credit reduced the open debt (70 -> 50), paid invoice not listed");
  ok(has("debts", "P-000001", "40.00"), "debts: supplier payable 40");
  // profit: gross 80; returns: PA resalable 3*(10-6)=12 + PB damaged 2*10=20 => 32 ; expenses 15 => net 33
  ok(has("profit", "80.00", "32.00", "33.00") , "profit: gross 80 - returns 32 - expenses 15 = 33 (payments not counted as income)");
  ok(has("parties", "C1", "C2", "S1"), "customers & suppliers report");
  ok(R.sales.includes("Filters") && R.sales.includes("Period"), "report prints filters + period");
  console.log("errors:", errs.length); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); if (fail) console.log(JSON.stringify(R, null, 1).slice(0, 3000));
  await b.close(); process.exit(fail ? 1 : 0);
})();
