// Migration of a legacy (v17) database copy to v18 + backup/restore with discounts. BASE=... node e2e/migration.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } }); const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  // 1) build a REAL legacy v17 database (no stockDocs table, no docId index, legacy-shaped rows) — a copy, never the production DB
  const legacy = await page.evaluate(async () => {
    const mod = await import("/src/lib/db.ts"); const Dexie = Object.getPrototypeOf(mod.db.constructor);
    const schema = {}; for (const t of mod.db.tables) schema[t.name] = [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)].join(", ");
    mod.db.close(); await mod.db.delete();
    delete schema.stockDocs; schema.movements = "++id, productId, type, date, refId, reference";
    const old = new Dexie("DistribDB"); old.version(17).stores(schema); await old.open();
    const img = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    await old.table("settings").add({ companyName: "Legacy Co", currency: "DH", language: "fr", saleSeq: 2, purchaseSeq: 1, paymentSeq: 1, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await old.table("users").add({ name: "Admin", role: "admin", active: true, createdAt: 1 });
    const c = await old.table("customers").add({ name: "Old Customer", phone: "0611", createdAt: 1 }), sp = await old.table("suppliers").add({ name: "Old Supplier", createdAt: 1 });
    const P = await old.table("products").add({ name: "Old Product", category: "Cat", image: img, stock: 30, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6, size: "medium" });
    await old.table("categories").add({ name: "Cat", createdAt: 1 }).catch(() => {});
    const day = Date.now() - 5 * 864e5;
    const sale = { customerId: c, customerName: "Old Customer", date: day, items: [{ productId: P, productName: "Old Product", quantity: 5, unitPurchasePrice: 6, priceType: "normal", priceBasis: "last", margin: 4, unitSellPrice: 10, lineTotal: 50, lineProfit: 20 }], total: 50, paid: 20, remaining: 30, profit: 20, invoiceNumber: "S-000001", paymentMethod: "cash" };
    const sid = await old.table("sales").add(sale);
    await old.table("purchases").add({ productId: P, supplierId: sp, quantity: 40, unitPrice: 6, total: 240, paid: 100, date: day, groupId: day, invoiceNumber: "P-000001", paymentMethod: "cash", remaining: 140 });
    await old.table("payments").add({ type: "customer", refType: "sale", refId: sid, amount: 10, date: day, invoiceNumber: "R-000001", refInvoiceNumber: "S-000001", partyName: "Old Customer", paymentMethod: "cash" });
    await old.table("movements").add({ productId: P, productName: "Old Product", type: "sale", quantity: 5, stockBefore: 35, stockAfter: 30, date: day, refType: "sale", refId: sid, reference: "S-000001" });
    await old.table("expenses").add({ description: "Old rent", amount: 12, category: "Rent", date: day, paymentMethod: "cash" });
    await old.table("activity").add({ action: "sale_create", details: "S-000001", userName: "Admin", date: day });
    const counts = {}; for (const t of old.tables) counts[t.name] = await t.count();
    const rows = { sale: await old.table("sales").toArray(), purchase: await old.table("purchases").toArray(), product: await old.table("products").toArray(), payment: await old.table("payments").toArray(), movement: await old.table("movements").toArray(), expense: await old.table("expenses").toArray() };
    old.close(); return { counts, rows, hadStockDocs: Object.keys(schema).includes("stockDocs"), uid };
  });
  ok(!legacy.hadStockDocs, "legacy copy built at schema v17 (no stockDocs table)");
  // 2) open it with the current app: Dexie upgrades v17 -> v18
  await page.evaluate((uid) => { sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid)); }, legacy.uid);
  await page.goto(BASE + "/"); await page.waitForTimeout(1500);
  const mig = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.open();
    const counts = {}; for (const t of db.tables) counts[t.name] = await t.count();
    return { ver: db.verno, counts, sale: await db.sales.toArray(), purchase: await db.purchases.toArray(), product: await db.products.toArray(), payment: await db.payments.toArray(), movement: await db.movements.toArray(), expense: await db.expenses.toArray(), hasDocId: db.movements.schema.idxByName.docId !== undefined, stockDocsTable: db.tables.some((t) => t.name === "stockDocs") };
  });
  ok(mig.ver === 18, "database is now schema v18 (" + mig.ver + ")");
  ok(mig.stockDocsTable && mig.counts.stockDocs === 0 && mig.hasDocId, "stockDocs table + movements.docId index created (additive)");
  for (const t of Object.keys(legacy.counts)) ok(mig.counts[t] === legacy.counts[t], `${t}: ${legacy.counts[t]} rows kept`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(legacy.rows.sale, mig.sale) && same(legacy.rows.purchase, mig.purchase) && same(legacy.rows.payment, mig.payment) && same(legacy.rows.movement, mig.movement) && same(legacy.rows.expense, mig.expense), "historical sales / purchases / payments / movements / expenses byte-identical after migration");
  ok(mig.product[0].image === legacy.rows.product[0].image && mig.product[0].stock === 30 && mig.product[0].name === "Old Product", "product + image intact");
  // 3) legacy data renders in the app and in reports
  await page.goto(BASE + "/history"); await page.waitForTimeout(2500);
  const hist = (await page.locator("body").innerText()).replace(/\s+/g, " "); ok(/S-000001|Old Customer/.test(hist), "legacy invoice listed in History: " + hist.slice(hist.indexOf("History"), hist.indexOf("History") + 200));
  await page.goto(BASE + "/profits"); await page.waitForTimeout(1500);
  const t = async (id) => (await page.getByTestId(id).innerText()).replace(/\s+/g, "");
  await page.getByText(/All|Tout|الكل/).first().click().catch(() => {});
  const fin = await page.evaluate(async () => (await import("/src/lib/finance.ts")).periodFinance(0, 8.64e15));
  ok(fin.revenue === 50 && fin.grossProfit === 20 && fin.expenses === 12 && fin.netProfit === 8, "profit figures on legacy data: revenue 50, gross 20, expenses 12, net 8");
  const debtsOk = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const s = (await db.sales.toArray())[0]; return s.total - s.paid; });
  ok(debtsOk === 30, "legacy customer debt still 30");
  // 4) new features on the migrated DB: discounted sale + return + new stock operation
  const nw = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const ops = await import("/src/lib/stock-ops.ts");
    const P = (await db.products.toArray())[0].id, c = (await db.customers.toArray())[0].id;
    const sid = await db.sales.add({ customerId: c, customerName: "Old Customer", date: Date.now(), items: [{ productId: P, productName: "Old Product", quantity: 10, unitPurchasePrice: 6, priceType: "normal", priceBasis: "last", margin: 4, unitSellPrice: 10, lineTotal: 100, lineProfit: 40 }], subtotal: 100, discount: 20, total: 80, paid: 80, remaining: 0, profit: 20, invoiceNumber: "S-000002", paymentMethod: "cash" });
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "customer_return", date: Date.now(), lines: [{ productId: P, quantity: 5, condition: "resalable" }], ref: { type: "sale", id: sid } });
    await ops.recordStockOperation({ requestId: ops.newRequestId(), kind: "damaged", date: Date.now(), lines: [{ productId: P, quantity: 1 }] });
    return { docs: await db.stockDocs.count(), stock: (await db.products.get(P)).stock, rec: await ops.reconcileStock() };
  });
  ok(nw.docs === 2 && nw.stock === 34, `new stock operations work on the migrated DB (docs ${nw.docs}, stock ${nw.stock})`);
  // 5) backup -> wipe -> restore keeps discounts, stockDocs, images
  const bk = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const { exportBackup } = await import("/src/lib/backup.ts");
    const blob = await exportBackup(); const text = await blob.text(); const parsed = JSON.parse(text);
    const snap = {}; for (const t of db.tables) snap[t.name] = await t.toArray();
    window.__bk = { text, snap: JSON.stringify(snap) };
    return { version: parsed.version, hasDiscount: parsed.data.sales.some((s) => s.discount === 20 && s.subtotal === 100), stockDocs: (parsed.data.stockDocs || []).length, img: parsed.data.products[0].image.startsWith("data:image") };
  });
  ok(bk.hasDiscount && bk.stockDocs === 2 && bk.img, "backup contains the discount/subtotal fields, stock documents and the product image");
  await page.evaluate(async () => { // wipe everything except users so we stay logged in
    const { db } = await import("/src/lib/db.ts"); for (const t of db.tables) if (t.name !== "users" && t.name !== "settings") await t.clear();
    sessionStorage.setItem("__bk_text", window.__bk.text); sessionStorage.setItem("__bk_snap", window.__bk.snap);
  });
  const wiped = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.sales.count()));
  ok(wiped === 0, "database wiped before restore");
  await Promise.all([page.waitForNavigation({ timeout: 20000 }).catch(() => {}), page.evaluate(async () => {
    const { restoreBackup } = await import("/src/lib/backup.ts"); await restoreBackup(new File([sessionStorage.getItem("__bk_text")], "backup.json", { type: "application/json" }));
  })]);
  await page.waitForTimeout(2500);
  const rest = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const snap = JSON.parse(sessionStorage.getItem("__bk_snap")); const out = {};
    for (const t of db.tables) { if (["activity", "users", "settings"].includes(t.name)) continue; out[t.name] = JSON.stringify(await t.toArray()) === JSON.stringify(snap[t.name]); }
    return out;
  });
  const bad = Object.entries(rest).filter(([, v]) => !v).map(([k]) => k);
  ok(bad.length === 0, "restore reproduces every table exactly (sales incl. discount, stockDocs, payments, movements, products+images)" + (bad.length ? " DIFF: " + bad : ""));
  // 6) restoring an OLD backup (v6 without stockDocs / discount) still works
  const oldRestore = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const { restoreBackup } = await import("/src/lib/backup.ts");
    const old = { app: "Trackit", version: 6, exportedAt: 1, data: { products: [{ id: 1, name: "BK", category: "", stock: 3, createdAt: 1, marginNormal: 1, marginWholesale: 1, marginSpecial: 1 }], purchases: [], sales: [], customers: [], suppliers: [], payments: [], users: await db.users.toArray(), expenses: [], settings: await db.settings.toArray(), activity: [], movements: [] } };
    sessionStorage.setItem("__old", "1");
    try { await restoreBackup(new File([JSON.stringify(old)], "old.json")); return "started"; } catch (e) { return "error:" + e.message; }
  }).catch(() => "navigated");
  await page.waitForTimeout(3500);
  const after = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return { products: (await db.products.toArray()).map((p) => p.name), docsKept: await db.stockDocs.count() }; });
  ok(after.products.length === 1 && after.products[0] === "BK", "an old (v6) backup without discount/stockDocs restores fine (" + oldRestore + ")");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
