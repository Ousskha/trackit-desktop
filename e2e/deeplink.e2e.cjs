// Deep-link E2E: BASE=http://localhost:5199 node e2e/deeplink.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); 
  const ids = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts");
    await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 1, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const cid = await db.customers.add({ name: "ZZ Customer Target", createdAt: Date.now() });
    const sid = await db.suppliers.add({ name: "YY Supplier Target", createdAt: Date.now() });
    const pid = await db.products.add({ name: "XX Product Target", category: "", stock: 5, createdAt: Date.now(), marginNormal: 1, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 2, lastPurchasePrice: 2 });
    const eid = await db.expenses.add({ description: "WW Expense Target", amount: 9, category: "x", date: Date.now() });
    await db.customers.add({ name: "Other", createdAt: Date.now() });
    const s1 = await db.sales.add({ customerId: cid, customerName: "ZZ Customer Target", date: Date.now(), items: [], total: 100, paid: 0, profit: 0, invoiceNumber: "S-000001" });
    await db.sales.add({ date: Date.now() - 1000, items: [], total: 5, paid: 5, profit: 0, invoiceNumber: "S-000002" });
    return { cid, sid, pid, eid, s1 };
  });
  const seen = async (u, txt, label) => {
    await page.goto(BASE + u); 
    const hit = await page.getByText(txt).first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
    ok(hit, label); return hit;
  };
  await seen(`/history?tab=sales&open=sale-${ids.s1}`, "S-000001", "sale deep link shows target invoice");
  ok(!(await page.getByText("S-000002").count()), "other invoice hidden in focus mode");
  await seen(`/customers?open=${ids.cid}`, "ZZ Customer Target", "customer opens");
  await page.waitForTimeout(500);
  ok(!page.url().includes("open="), "open param cleared after opening");
  await seen(`/suppliers?open=${ids.sid}`, "YY Supplier Target", "supplier opens");
  await seen(`/products?open=${ids.pid}`, "XX Product Target", "product opens");
  await seen(`/expenses?open=${ids.eid}`, "WW Expense Target", "expense opens");
  await page.goto(BASE + `/stock?tab=movements&q=SD-1`);
  ok(await page.locator('input[value="SD-1"]').first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false), "stock opens movements tab with query");
  console.log("page errors:", errs.length, errs.slice(0, 3));
  ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
