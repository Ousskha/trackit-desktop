// Business reports (Phase 3): numbers are checked against hand-computed values. BASE=... node e2e/business-reports.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const text = (h) => h.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const kpis = (h) => { const m = {}; for (const r of h.matchAll(/<div class="kpi[^"]*">([^<]*)<b>([^<]*)<\/b>/g)) m[r[1].trim()] = r[2].trim(); return m; };
const num = (s) => parseFloat(String(s).replace(/[^0-9.\-]/g, ""));
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "Test Co", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "en");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const now = Date.now(), old = now - 60 * 864e5;
    const oil = await db.products.add({ name: "Oil", category: "Food", unit: "L", stock: 40, createdAt: 1, marginNormal: 3, lastPurchasePrice: 7, firstPurchasePrice: 7 });
    const box = await db.products.add({ name: "Box", category: "Packaging", unit: "pcs", stock: 3, createdAt: 1, marginNormal: 1, lastPurchasePrice: 2, firstPurchasePrice: 2 });
    const rice = await db.products.add({ name: "Rice", category: "Food", unit: "kg", stock: 0, createdAt: 1, marginNormal: 2, lastPurchasePrice: 5, firstPurchasePrice: 5 });
    const alice = await db.customers.add({ name: "Alice", createdAt: 1 }), bob = await db.customers.add({ name: "Bob", createdAt: 1 }), carol = await db.customers.add({ name: "Carol", createdAt: 1 });
    const supA = await db.suppliers.add({ name: "SupA", createdAt: 1 }), supB = await db.suppliers.add({ name: "SupB", createdAt: 1 });
    const line = (pid, nm, q, buy, sell) => ({ productId: pid, productName: nm, quantity: q, unitPurchasePrice: buy, priceType: "normal", priceBasis: "last", margin: sell - buy, unitSellPrice: sell, lineTotal: q * sell, lineProfit: q * (sell - buy) });
    const S = (o) => db.sales.add({ date: now, paymentMethod: "cash", ...o });
    const s1 = await S({ customerId: alice, customerName: "Alice", items: [line(oil, "Oil", 3, 7, 10)], total: 30, paid: 10, profit: 9, remaining: 20, invoiceNumber: "F-1" });
    await S({ customerId: bob, customerName: "Bob", items: [line(box, "Box", 10, 2, 3)], total: 30, paid: 30, profit: 10, remaining: 0, invoiceNumber: "F-2", paymentMethod: "transfer" });
    await S({ customerId: alice, customerName: "Alice", date: old, items: [line(oil, "Oil", 2, 7, 10)], total: 20, paid: 0, profit: 6, remaining: 20, invoiceNumber: "F-3" });
    await S({ customerId: bob, customerName: "Bob", items: [line(oil, "Oil", 5, 7, 10)], total: 0, paid: 0, profit: 0, remaining: 0, invoiceNumber: "F-4", voided: { at: now, reason: "wrong invoice", original: { total: 50 } } });
    await S({ customerId: carol, customerName: "Carol", items: [line(rice, "Rice", 50, 3, 5)].map((l) => ({ ...l, lineProfit: 30, unitPurchasePrice: 4.4, margin: .6 })), total: 100, paid: 0, profit: 30, remaining: 100, invoiceNumber: "F-5" });
    const p1 = await db.purchases.add({ productId: oil, supplierId: supA, quantity: 10, unitPrice: 7, total: 70, paid: 30, remaining: 40, date: now, groupId: 1, invoiceNumber: "A-1", paymentMethod: "cheque" });
    await db.purchases.add({ productId: box, supplierId: supB, quantity: 50, unitPrice: 2, total: 100, paid: 100, remaining: 0, date: now, groupId: 2, invoiceNumber: "B-1", paymentMethod: "cash" });
    await db.payments.add({ type: "customer", refType: "sale", refId: s1, amount: 5, date: now, invoiceNumber: "R-1", refInvoiceNumber: "F-1", partyName: "Alice", paymentMethod: "cash", balanceAfter: 20 });
    await db.payments.add({ type: "customer", refType: "sale", refId: s1, amount: 10, date: now, invoiceNumber: "R-3", refInvoiceNumber: "F-1", partyName: "Alice", kind: "return_credit" });
    await db.payments.add({ type: "supplier", refType: "purchase", refId: p1, amount: 5, date: now, invoiceNumber: "R-2", refInvoiceNumber: "A-1", partyName: "SupA", paymentMethod: "cash", balanceAfter: 40 });
    await db.expenses.add({ description: "Rent", amount: 100, date: now, category: "other", paymentMethod: "cash", createdAt: now });
    await db.movements.add({ productId: oil, productName: "Oil", type: "purchase", quantity: 10, stockBefore: 30, stockAfter: 40, date: now, unitCost: 7, reference: "A-1", partyName: "SupA" });
    await db.movements.add({ productId: box, productName: "Box", type: "purchase", quantity: 50, stockBefore: 0, stockAfter: 50, date: now, unitCost: 2, reference: "B-1" });
    await db.movements.add({ productId: box, productName: "Box", type: "sale", quantity: 10, stockBefore: 50, stockAfter: 40, date: now, reference: "F-2", partyName: "Bob" });
    await db.movements.add({ productId: box, productName: "Box", type: "adjustment", quantity: 37, stockBefore: 40, stockAfter: 3, date: now, note: "count" });
    await db.stockDocs.add({ number: "SD-1", kind: "customer_return", date: now, createdAt: now, items: [{ productId: oil, productName: "Oil", quantity: 1, unitValue: 10, lineTotal: 10, stockBefore: 40, stockAfter: 41, condition: "resalable" }], total: 10, refType: "sale", refId: s1, refNumber: "F-1", partyType: "customer", partyId: alice, partyName: "Alice", appliedToDebt: 10, cashSettlement: 0 });
    await db.stockDocs.add({ number: "SD-2", kind: "supplier_return", date: now, createdAt: now, items: [{ productId: box, productName: "Box", quantity: 5, unitValue: 2, lineTotal: 10, stockBefore: 8, stockAfter: 3, condition: "resalable" }], total: 10, refType: "purchase", refId: p1, refNumber: "A-1", partyType: "supplier", partyId: supB, partyName: "SupB", appliedToDebt: 0, cashSettlement: 10 });
  });
  await page.goto(BASE + "/"); await page.waitForTimeout(1500);
  const run = (kind, f = {}, lang = "en") => page.evaluate(async ({ kind, f, lang }) => {
    const { db } = await import("/src/lib/db.ts"); const ip = await import("/src/lib/invoice-preview.ts"); const rf = await import("/src/lib/reports-filtered.ts");
    const s = (await db.settings.toArray())[0]; let out = null; const off = ip.onInvoicePreview((p) => { out = p; });
    const ids = {}; for (const c of await db.customers.toArray()) ids[c.name] = c.id; for (const c of await db.suppliers.toArray()) ids[c.name] = c.id;
    const ff = { ...f }; if (ff.customerId) ff.customerId = ids[ff.customerId]; if (ff.supplierId) ff.supplierId = ids[ff.supplierId];
    try { await rf.showFilteredReport(s, lang, kind, ff); } finally { off(); }
    return out && { html: out.html, filename: out.filename, title: out.title };
  }, { kind, f, lang });
  const T = async (kind, f, lang) => { const r = await run(kind, f, lang); return { ...r, txt: text(r.html), k: kpis(r.html) }; };

  // ---- Debts
  let r = await T("debts", {});
  ok(num(r.k["Customer receivables"] ?? r.k["Owed to us"] ?? Object.values(r.k)[0]) !== undefined, "debts report generated");
  const dk = Object.entries(r.k); console.log("   debts KPIs:", JSON.stringify(r.k));
  ok(/Customer receivables/.test(r.txt) && /Supplier payables/.test(r.txt), "debts: customers and suppliers are in separate sections");
  ok(dk.some(([k, v]) => /receiv|owed/i.test(k) && num(v) === 140) && dk.some(([k, v]) => /payable|we owe/i.test(k) && num(v) === 40), "debts: receivables 140 (20+20+100), payables 40 (70-30)");
  ok(!/F-4/.test(r.txt) && !/F-2/.test(r.txt), "debts: cancelled and fully paid invoices are not listed");
  ok(/Original amount/.test(r.txt) && /Partial|Unpaid/.test(r.txt) && /1 · /.test(r.txt), "debts: original amount, status and partial-payment count/date are shown");
  const order = (h) => [...h.matchAll(/<tr class="sec"><td[^>]*><b>([^<]+)<\/b>/g)].map((m) => m[1]);
  r = await T("debts", { sort: "remaining", supplierId: undefined, mode: "detailed" }); ok(order(r.html).slice(0, 3).join() === "Carol,Alice,SupA", "debts sort by remaining: " + order(r.html).join());
  r = await T("debts", { sort: "oldest" }); ok(order(r.html)[0] === "Alice", "debts sort by oldest debt: " + order(r.html).join());
  r = await T("debts", { sort: "invoices" }); ok(order(r.html)[0] === "Alice", "debts sort by number of invoices: " + order(r.html).join());
  r = await T("debts", { customerId: "Alice" }); ok(!/Supplier payables/.test(r.txt) && /Alice/.test(r.txt) && !/Carol/.test(r.txt), "debts: single customer only, no supplier section");
  r = await T("debts", { supplierId: "SupA" }); ok(!/Customer receivables/.test(r.txt) && /SupA/.test(r.txt), "debts: single supplier only, no customer section");
  r = await T("debts", { status: "paid" }); ok(/Bob/.test(r.txt) || /SupB/.test(r.txt), "debts status filter 'paid' lists settled invoices: " + (/Bob/.test(r.txt) ? "Bob" : "") );
  r = await T("debts", { mode: "summary" }); ok(!/F-1/.test(r.txt) && /Oldest debt/.test(r.txt) && /Alice/.test(r.txt), "debts summary: per-party figures, no invoice list");
  // ---- Sales
  r = await T("sales", {}); console.log("   sales KPIs:", JSON.stringify(r.k));
  ok(Object.entries(r.k).some(([k, v]) => /revenue|total sales/i.test(k) && num(v) === 180), "sales total 180 (cancelled F-4 excluded)");
  ok(!/F-4/.test(r.txt) && /F-5/.test(r.txt), "cancelled invoice not in sales");
  ok(Object.entries(r.k).some(([k, v]) => /Average invoice/.test(k) && num(v) === 45) && Object.entries(r.k).some(([k, v]) => /Credit sales/.test(k) && num(v) === 150), "sales: average invoice 45, credit sales 150");
  r = await T("sales", { mode: "summary" }); ok(!/F-1/.test(r.txt) && /Best-selling products/.test(r.txt) && /Best-selling categories/.test(r.txt), "sales summary has best sellers, no invoice rows");
  const top = [...r.html.matchAll(/<h2>Best-selling products<\/h2>[\s\S]*?<tbody><tr><td class="l">([^<]+)</g)].map((m) => m[1]); ok(top[0] === "Rice", "best-selling product by revenue = Rice (100): " + top[0]);
  const topc = [...r.html.matchAll(/<h2>Best-selling categories<\/h2>[\s\S]*?<tbody><tr><td class="l">([^<]+)</g)].map((m) => m[1]); ok(topc[0] === "Food", "best-selling category = Food: " + topc[0]);
  ok(/Summary/.test(r.filename) && !/Summary/.test((await T("sales", {})).filename), "summary and detailed export to different file names");
  r = await T("sales", { sort: "total" }); const invs = [...r.html.matchAll(/<td>(F-\d)<\/td>/g)].map((m) => m[1]); ok(invs[0] === "F-5", "sales sorted by amount: " + invs.join());
  r = await T("sales", { category: "Packaging" }); ok(Object.entries(r.k).some(([k, v]) => /revenue/i.test(k) && num(v) === 30), "sales category filter Packaging = 30");
  // ---- Purchases
  r = await T("purchases", {}); console.log("   purchases KPIs:", JSON.stringify(r.k));
  const pv = Object.values(r.k).map(num); ok(pv.includes(170) && pv.includes(130) && pv.includes(40), "purchases: total 170, paid 130, remaining 40");
  r = await T("purchases", { mode: "summary" }); ok(/Most purchased products/.test(r.txt) && /By supplier/.test(r.txt) && !/A-1/.test(r.txt), "purchases summary: suppliers + most purchased, no invoice list");
  // ---- Payments
  r = await T("payments", {}); console.log("   payments KPIs:", JSON.stringify(r.k));
  ok(num(r.k["Received from customers"]) === 40 && num(r.k["Paid to suppliers"]) === 130, "payments: received 40, paid 130 kept separate");
  ok(num(r.k["Return credits (not cash)"]) === 10, "payments: return credit shown apart from cash (10)");
  r = await T("payments", { direction: "in" }); ok(num(r.k["Paid to suppliers"]) === 0 && num(r.k["Received from customers"]) === 40, "payments direction filter 'in'");
  r = await T("payments", { paymentMethod: "transfer" }); ok(num(r.k["Received from customers"]) === 30 && num(r.k["Paid to suppliers"]) === 0, "payments method filter transfer = 30");
  r = await T("payments", { invoice: "R-2" }); ok(num(r.k["Paid to suppliers"]) === 5 && num(r.k["Received from customers"]) === 0, "payments invoice filter R-2");
  r = await T("payments", { customerId: "Alice" }); ok(num(r.k["Received from customers"]) === 10, "payments customer filter Alice = 5 later + 5 at invoice");
  r = await T("payments", { mode: "summary" }); ok(/By payment method/.test(r.txt), "payments summary");
  // ---- Valuation (current cost) BEFORE the cost change
  r = await T("valuation", {}); console.log("   valuation KPIs:", JSON.stringify(r.k));
  ok(num(r.k["Stock value"] ?? r.k[Object.keys(r.k).find((k) => /value/i.test(k) && !/Potential/.test(k))]) === 286, "valuation: stock value 286 (280+6)");
  ok(num(r.k["Potential sales value"]) === 409, "valuation: potential sales value 409");
  ok(num(r.k["Low stock"]) === 1 && num(r.k["Out of stock"]) === 1, "valuation: 1 low-stock, 1 out-of-stock");
  ok(/Quantities by unit/.test(r.txt) && !/\b43\b/.test(r.txt), "valuation: quantities listed per unit, never summed across units");
  r = await T("valuation", { stock: "low" }); ok(/Box/.test(r.txt) && !/Oil/.test(r.txt) && !/Rice/.test(r.txt), "valuation low-stock filter");
  r = await T("valuation", { stock: "out" }); ok(/Rice/.test(r.txt) && !/Oil/.test(r.txt), "valuation out-of-stock filter");
  r = await T("valuation", { mode: "summary" }); ok(/By category|Category/.test(r.txt) && !/<td class="l">Oil/.test(r.html), "valuation summary groups by category");
  // ---- Movements
  r = await T("movements", {}); console.log("   movements KPIs:", JSON.stringify(r.k));
  ok(/\(L\)/.test(JSON.stringify(r.k)) && /\(pcs\)/.test(JSON.stringify(r.k)), "movements: totals are given per unit");
  ok(!Object.values(r.k).some((v) => /\b60\b/.test(v)), "movements: litres and pieces are not added together");
  ok(/Purchase/.test(r.txt) && /Sale/.test(r.txt) && /Adjustment/.test(r.txt) && /count/.test(r.txt), "movements: purchases, sales and adjustments with reason listed");
  r = await T("movements", { mode: "summary" }); ok(/By type/.test(r.txt) && !/B-1/.test(r.txt), "movements summary by type/unit");
  // ---- Returns & cancellations
  r = await T("returns", {}); console.log("   returns KPIs:", JSON.stringify(r.k));
  ok(/Accounting reversal/.test(r.txt) && /Cash refund/.test(r.txt) && /Stock correction/.test(r.txt), "returns: reversal, cash refund and stock-correction columns");
  ok(/Cancelled invoices/.test(r.txt) && /F-4/.test(r.txt) && /wrong invoice/.test(r.txt) && /not an automatic cash refund/.test(r.txt), "returns: cancelled invoice listed with reason, explained as accounting reversal");
  ok(/Customer return/i.test(r.txt) && /Supplier return/i.test(r.txt), "customer and supplier returns are separated");
  // ---- Profit (historical cost)
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); for (const p of await db.products.toArray()) await db.products.update(p.id, { lastPurchasePrice: 99, firstPurchasePrice: 99 }); });
  r = await T("profit", {}); console.log("   profit KPIs:", JSON.stringify(r.k));
  ok(num(r.k["Cost of goods sold"]) === 125 && num(r.k["Sales revenue"]) === 180, "profit: revenue 180, COGS 125 from the cost at the time of sale (current cost 99 ignored)");
  r = await T("profit", { mode: "summary" }); ok(/By month/.test(r.txt) && !/F-1/.test(r.txt), "profit summary by month");
  // ---- statement summary and Arabic/French no-leak
  r = await T("expenses", { mode: "summary" }); ok(/Rent/.test(r.txt) === false && /Category/.test(r.txt), "expenses summary groups by category");
  for (const lang of ["ar", "fr"]) for (const k of ["debts", "payments", "valuation", "movements", "returns", "sales"]) for (const mode of ["detailed", "summary"]) {
    const x = await T(k, { mode }, lang); const t2 = x.txt.replace(/\b[A-Z]{1,3}-\d+\b/g, " ");
    if (lang === "ar") { const lat = (t2.match(/[A-Za-z]{2,}/g) || []).filter((w) => !/^(DH|MAD|Test|Co|Alice|Bob|Carol|SupA|SupB|Oil|Box|Rice|Food|Packaging|pcs|kg|L|Rent|wrong|invoice|count|other)$/.test(w)); ok(lat.length === 0, `[ar] ${k}/${mode}: no Latin UI text${lat.length ? " — " + [...new Set(lat)].slice(0, 8) : ""}`); }
    else { const en = t2.match(/\b(Summary|Detailed|Customer receivables|Supplier payables|Received from customers|Stock valuation|Original amount|Best-selling|Cancelled invoices|Accounting reversal)\b/); ok(!en, `[fr] ${k}/${mode}: no English labels${en ? " — " + en[0] : ""}`); }
  }
  // ---- administrative activity (CRUD) never leaks into commercial reports
  const kBefore = { m: (await T("movements", {})).k["Count"], sales: JSON.stringify((await T("sales", {})).k), pay: JSON.stringify((await T("payments", {})).k), val: JSON.stringify((await T("valuation", {})).k) };
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const p = (await db.products.toArray())[0]; await db.products.update(p.id, { name: p.name, category: "Renamed category" }); await db.products.add({ name: "Brand new product", category: "New cat", stock: 0, unit: "kg", createdAt: 9 }); for (const a of ["product_add", "product_edit", "category_rename", "settings_edit"]) await db.activity.add({ action: a, details: "ADMIN-ONLY-MARKER", userName: "A", date: Date.now() }); });
  const kAfter = { m: (await T("movements", {})).k["Count"], sales: JSON.stringify((await T("sales", {})).k), pay: JSON.stringify((await T("payments", {})).k) };
  ok(kBefore.m === kAfter.m && kBefore.sales === kAfter.sales && kBefore.pay === kAfter.pay, "adding/editing products and categories creates no stock movement, sale or payment in the reports");
  let leak = false; for (const k of ["sales", "purchases", "movements", "payments", "debts", "returns", "valuation", "profit", "expenses"]) if (/ADMIN-ONLY-MARKER|product_edit|category_rename/.test((await T(k, {})).html)) leak = true;
  ok(!leak, "audit-log entries never appear in any commercial report");
  ok(Number((await T("valuation", {})).k["Count"]) === 4, "stock valuation lists the new product (an inventory fact) but as a product, not as a movement");

  // ---- Builder UI: modes, sort, saved configurations
  await page.goto(BASE + "/profits"); await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "PDF" }).first().click(); await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Debts", exact: true }).click(); await page.waitForTimeout(200);
  ok((await page.getByTestId("rep-mode").count()) === 1 && (await page.getByTestId("rep-sort").count()) === 1, "builder shows mode and sort for debts");
  await page.getByTestId("rep-mode").selectOption("summary"); await page.getByTestId("rep-sort").selectOption("oldest");
  await page.getByTestId("rep-cname").fill("Debts summary old"); await page.getByTestId("rep-save").click(); await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Payments", exact: true }).click(); await page.waitForTimeout(200);
  ok((await page.getByTestId("rep-dir").count()) === 1 && (await page.getByTestId("rep-invoice").count()) === 1, "builder shows direction and invoice filters for payments");
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  await page.reload(); await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "PDF" }).first().click(); await page.waitForTimeout(800);
  const opts = await page.$$eval("[data-testid=rep-saved] option", (e) => e.map((x) => x.textContent)); ok(opts.includes("Debts summary old"), "saved report configuration persists after reload");
  const sid = await page.$$eval("[data-testid=rep-saved] option", (e) => e.find((x) => x.textContent === "Debts summary old").value);
  await page.getByTestId("rep-saved").selectOption(sid); await page.waitForTimeout(300);
  ok((await page.getByTestId("rep-mode").inputValue()) === "summary" && (await page.getByTestId("rep-sort").inputValue()) === "oldest", "loading a saved configuration restores type, mode and sort");
  await page.getByTestId("run-filtered").click(); await page.waitForTimeout(1500);
  ok(/Debts report/.test(await page.evaluate(() => document.body.innerText)) || (await page.locator("iframe").count()) > 0, "running a saved configuration opens the report preview");
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
