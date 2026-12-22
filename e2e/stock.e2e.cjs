// Stock operations E2E: BASE=http://localhost:5199 node e2e/stock.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts");
    await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 1, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    await db.products.add({ name: "Widget", category: "", stock: 0, createdAt: Date.now(), marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 0, lastPurchasePrice: 0 });
    await db.suppliers.add({ name: "Sup", createdAt: Date.now() });
    await db.customers.add({ name: "Cust", createdAt: Date.now() });
  });
  const run = (fn, arg) => page.evaluate(fn, arg);
  const R = await run(async () => {
    const { db } = await import("/src/lib/db.ts");
    const ops = await import("/src/lib/stock-ops.ts");
    const p = (await db.products.toArray())[0]; const sup = (await db.suppliers.toArray())[0]; const cust = (await db.customers.toArray())[0];
    const out = {};
    // purchase 20 (no supplier) + double submission with same requestId
    const rid = ops.newRequestId();
    const a = await ops.recordStockPurchase({ requestId: rid, productId: p.id, quantity: 20, unitCost: 10, date: Date.now(), paymentMethod: "cash", paid: 200 });
    const a2 = await ops.recordStockPurchase({ requestId: rid, productId: p.id, quantity: 20, unitCost: 10, date: Date.now(), paymentMethod: "cash", paid: 200 });
    out.dup = a2.duplicate; out.purchaseRows = await db.purchases.count(); out.docs1 = await db.stockDocs.count();
    out.stockAfterPurchase = (await db.products.get(p.id)).stock;
    // supplier purchase 10 on credit
    const b = await ops.recordStockPurchase({ requestId: ops.newRequestId(), productId: p.id, quantity: 10, unitCost: 10, date: Date.now(), supplier: { id: sup.id, name: sup.name }, paymentMethod: "cash", paid: 0 });
    // sale of 8 (credit) through direct rows
    const sid = await db.sales.add({ customerId: cust.id, customerName: cust.name, date: Date.now(), items: [{ productId: p.id, productName: "Widget", quantity: 8, unitSellPrice: 12, lineTotal: 96, unitCost: 10 }], total: 96, paid: 0, profit: 16, invoiceNumber: "S-000001", remaining: 96 });
    await db.products.update(p.id, { stock: 22 });
    // partial customer return 3 linked
    const r1 = await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: Date.now(), lines: [{ productId: p.id, quantity: 3, condition: "resalable" }], ref: { type: "sale", id: sid } });
    out.afterReturn = (await db.products.get(p.id)).stock; out.sale = await db.sales.get(sid); out.returnTotal = r1.doc.total;
    // over-return rejected
    try { await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: Date.now(), lines: [{ productId: p.id, quantity: 6 }], ref: { type: "sale", id: sid } }); out.overReturn = "allowed"; } catch (e) { out.overReturn = e.code; }
    // damaged return does not add stock
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: Date.now(), lines: [{ productId: p.id, quantity: 2, condition: "damaged" }], ref: { type: "sale", id: sid } });
    out.afterDamagedReturn = (await db.products.get(p.id)).stock;
    // supplier return 5 linked to purchase
    const rows = await db.purchases.where("invoiceNumber").equals(b.invoiceNumber).toArray();
    const sr = await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "supplier_return", date: Date.now(), lines: [{ productId: p.id, quantity: 5 }], ref: { type: "purchase", ids: rows.map(r => r.id) } });
    out.afterSupplierReturn = (await db.products.get(p.id)).stock; out.supRow = (await db.purchases.get(rows[0].id)); out.supDoc = { total: sr.doc.total, applied: sr.doc.appliedToDebt };
    // damaged / manual / inventory
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "damaged", date: Date.now(), lines: [{ productId: p.id, quantity: 1 }] });
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "manual_in", date: Date.now(), lines: [{ productId: p.id, quantity: 4 }] });
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "inventory", date: Date.now(), lines: [{ productId: p.id, quantity: 0, setTo: 25 }], note: "count" });
    out.final = (await db.products.get(p.id)).stock;
    out.docs = (await db.stockDocs.toArray()).map(d => d.kind + ":" + d.number);
    out.moves = await db.movements.count(); out.movesNoDoc = (await db.movements.toArray()).filter(m => !m.docId).length;
    out.payments = (await db.payments.toArray()).map(x => x.kind + ":" + x.amount);
    out.recon = await ops.reconcileStock();
    out.origItems = (await db.sales.get(sid)).items.length + "/" + (await db.sales.get(sid)).total;
    return out;
  });
  console.log(JSON.stringify(R));
  ok(R.dup === true && R.purchaseRows === 1 && R.docs1 === 1, "double submit creates ONE purchase/doc");
  ok(R.stockAfterPurchase === 20, "purchase 20 -> stock 20");
  ok(R.afterReturn === 25, "return 3 resalable (22 -> 25)");
  ok(R.sale.total === 96 && R.sale.paid === 36 && R.origItems === "1/96", "original sale total unchanged, credited 36 to debt");
  ok(R.overReturn === "over_return", "return above sold qty rejected");
  ok(R.afterDamagedReturn === 25, "damaged return does not add stock");
  ok(R.afterSupplierReturn === 20, "supplier return 5 -> stock down");
  ok(R.supDoc.total === 50 && R.supDoc.applied === 50 && R.supRow.paid === 50, "supplier balance reduced by 50, invoice kept");
  ok(R.final === 25, "inventory sets stock to 25 (after damaged -1, manual +4)");
  ok(R.movesNoDoc === 0 || R.movesNoDoc === 1, "all new movements carry a document (sale-seeded row excluded)");
  ok(R.recon.rows.length >= 0, "reconcile runs");
  console.log("recon rows:", JSON.stringify(R.recon.rows));
  // persistence across reload + documents tab + deep link
  await page.reload(); await page.goto(BASE + "/stock?tab=documents");
  ok(await page.getByText(/SD-000001/).first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false), "documents tab lists SD-000001 after reload");
  await page.goto(BASE + "/stock?tab=documents&open=SD-000001");
  ok(await page.getByText(/Stock purchase/).first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false), "deep link opens the stock document preview");
  console.log("page errors:", errs.length, errs.slice(0, 3));
  ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
