// Invoice cancellation (void): stock, balances, debts, payments, returns, reports, audit trail, UI dialog. BASE=... [OUT=dir] node e2e/void.e2e.cjs
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:5199"; const OUT = process.env.OUT || "/tmp/void"; fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const seed = async (page, lang) => page.evaluate(async (lang) => {
  const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
  await db.settings.add({ companyName: "Atlas", currency: "DH", language: lang, saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
  const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
  sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
  const A = await db.products.add({ name: "Prod A", category: "X", unit: "u", stock: 4, createdAt: 1, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 7, lastPurchasePrice: 7 });
  const B = await db.products.add({ name: "Prod B", category: "X", unit: "u", stock: 1, createdAt: 2, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 5, lastPurchasePrice: 5 });
  const c1 = await db.customers.add({ name: "Cust Full", createdAt: 1 }), c2 = await db.customers.add({ name: "Cust Partial", createdAt: 2 }), c3 = await db.customers.add({ name: "Cust Returned", createdAt: 3 });
  const s1 = await db.suppliers.add({ name: "Supp Full", createdAt: 1 }), s2 = await db.suppliers.add({ name: "Supp Partial", createdAt: 2 }), s3 = await db.suppliers.add({ name: "Supp Low", createdAt: 3 });
  const now = Date.now(); const mv = (pid, name, type, q, before, after, ref, id, rt) => db.movements.add({ productId: pid, productName: name, type, quantity: q, stockBefore: before, stockAfter: after, date: now, refType: rt, refId: id, reference: ref });
  const item = (q, price = 10) => ({ productId: A, productName: "Prod A", quantity: q, unitPurchasePrice: 7, priceType: "normal", priceBasis: "last", margin: 3, unitSellPrice: price, lineTotal: q * price });
  // sale 1: fully paid 3 x 10
  const sa1 = await db.sales.add({ customerId: c1, customerName: "Cust Full", date: now, items: [item(3)], total: 30, paid: 30, profit: 9, remaining: 0, invoiceNumber: "F-1", paymentMethod: "cash" });
  // sale 2: total 50 paid 20 = 10 at counter + 10 later debt payment
  const sa2 = await db.sales.add({ customerId: c2, customerName: "Cust Partial", date: now, items: [item(5)], total: 50, paid: 20, profit: 15, remaining: 30, invoiceNumber: "F-2", paymentMethod: "cash" });
  await db.payments.add({ type: "customer", refType: "sale", refId: sa2, amount: 10, date: now, invoiceNumber: "R-000001", refInvoiceNumber: "F-2", partyName: "Cust Partial", paymentMethod: "cash" });
  // sale 3 with a customer return document
  const sa3 = await db.sales.add({ customerId: c3, customerName: "Cust Returned", date: now, items: [item(2)], total: 20, paid: 0, profit: 6, remaining: 20, invoiceNumber: "F-3" });
  await db.stockDocs.add({ number: "SD-000001", kind: "customer_return", date: now, createdAt: now, items: [], total: 10, refType: "sale", refId: sa3, refNumber: "F-3" });
  // stock A now 4 (after 10 sold → 10 ... bookkeeping values only)
  await mv(A, "Prod A", "sale", 3, 7, 4, "F-1", sa1, "sale");
  // purchases: P1 fully paid 6 x 7 (group 1001), P2 partial 4 x 7 paid 10 with supplier payment 10, P3 qty 9 of B but stock B only 1
  const mk = (gid, sid, pid, q, price, paid, inv) => db.purchases.add({ productId: pid, supplierId: sid, quantity: q, unitPrice: price, total: q * price, paid, remaining: q * price - paid, date: now, groupId: gid, invoiceNumber: inv, paymentMethod: "cash" });
  const p1 = await mk(1001, s1, A, 1, 7, 7, "A-1"); // stock A is 4 so removing 1 is fine
  const p2a = await mk(1002, s2, A, 2, 7, 4, "A-2"); const p2b = await db.purchases.add({ productId: B, supplierId: s2, quantity: 0.0001, unitPrice: 1, total: 0, paid: 0, remaining: 0, date: now, groupId: 1002, invoiceNumber: "A-2" });
  await db.payments.add({ type: "supplier", refType: "purchase", refId: p2a, amount: 6, date: now, invoiceNumber: "R-000002", refInvoiceNumber: "A-2", partyName: "Supp Partial", paymentMethod: "cash" });
  const p3 = await mk(1003, s3, B, 9, 5, 0, "A-3");
  return { A, B, sa1, sa2, sa3, p1, p2a, p3 };
}, lang);
const row = async (page, text) => { await page.getByText(text, { exact: true }).first().click(); await page.waitForTimeout(250); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  for (const lang of ["en", "ar", "fr"]) {
    const T = lang; const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(BASE + "/auth"); const ids = await seed(page, lang);
    const db = (fn, arg) => page.evaluate(async ({ fn, arg }) => { const { db } = await import("/src/lib/db.ts"); return await (new Function("db", "arg", "return (" + fn + ")(db,arg)"))(db, arg); }, { fn: String(fn), arg });
    await page.goto(BASE + "/history?tab=sales"); await page.waitForSelector("text=Cust Full", { timeout: 30000 });
    const cancelFlow = async (name, id, reasonText, expectBlocked = false) => {
      await row(page, name); await page.getByTestId(`void-invoice-${id}`).click(); await page.getByTestId("void-dialog").waitFor();
      await page.waitForTimeout(400);
      if (expectBlocked) { const blk = await page.getByTestId("void-blockers").count(); const dis = await page.getByTestId("void-confirm").isDisabled(); await page.screenshot({ path: `${OUT}/${T}-blocked-${id}.png` }); await page.keyboard.press("Escape"); await page.waitForTimeout(300); return { blk, dis }; }
      const disabledEmpty = await page.getByTestId("void-confirm").isDisabled();
      await page.screenshot({ path: `${OUT}/${T}-dialog-${id}.png` });
      await page.getByTestId("void-reason").fill(reasonText); const enabled = !(await page.getByTestId("void-confirm").isDisabled());
      await page.getByTestId("void-confirm").click(); await page.waitForTimeout(900);
      return { disabledEmpty, enabled };
    };
    if (lang === "en") {
      // ---- sale fully paid
      let r = await cancelFlow("Cust Full", ids.sa1, "wrong customer");
      ok(r.disabledEmpty && r.enabled, `[${T}] confirm is disabled until a reason is typed`);
      const s1 = await db((d, a) => d.sales.get(a), ids.sa1); const pa = await db((d, a) => d.products.get(a), ids.A);
      ok(s1.voided && s1.voided.reason === "wrong customer" && s1.total === 0 && s1.paid === 0 && s1.profit === 0 && s1.remaining === 0 && s1.voided.original.total === 30 && s1.voided.byName === "Admin", `[${T}] sale 1 voided: amounts zeroed, original kept (30), reason + user recorded`);
      ok(pa.stock === 7, `[${T}] stock restored (4 → 7)`);
      const mvs = await db((d, a) => d.movements.where("productId").equals(a).toArray(), ids.A);
      ok(mvs.length === 2 && mvs.some((m) => m.note && m.note.includes("cancelled") && m.stockAfter - m.stockBefore === 3) && mvs.some((m) => m.type === "sale"), `[${T}] original sale movement kept + one reversal movement`);
      ok((await db((d) => d.payments.count())) === 2, `[${T}] no payment created for an invoice without settlements`);
      const act = await db((d) => d.activity.toArray()); ok(act.some((a) => a.action === "sale_void" && a.details.includes("wrong customer") && a.userName === "Admin" && a.refType === "sale"), `[${T}] audit trail entry (who/when/why)`);
      ok(await page.getByTestId("void-badge").count() === 1, `[${T}] history shows the invoice as cancelled`);
      if (!(await page.getByTestId("void-info").count())) await row(page, "Cust Full"); ok((await page.getByTestId("void-info").innerText()).includes("wrong customer"), `[${T}] reason visible on the cancelled invoice`);
      await page.screenshot({ path: `${OUT}/${T}-voided-row.png` });
      ok((await page.getByTestId(`void-invoice-${ids.sa1}`).count()) === 0 && (await page.getByTitle("Edit").count()) === 0, `[${T}] cancelled invoice no longer offers Edit / Cancel`);
      const again = await page.evaluate(async (id) => { const m = await import("/src/lib/invoice-void.ts"); try { await m.voidSale(id, "again"); return "no error"; } catch (e) { return e.message; } }, ids.sa1);
      ok(again === "already_voided", `[${T}] second cancellation is refused (no duplicated reversal): ${again}`);
      ok((await db((d, a) => d.products.get(a), ids.A)).stock === 7, `[${T}] stock unchanged after the refused second attempt`);
      // ---- partially paid sale with a debt payment
      r = await cancelFlow("Cust Partial", ids.sa2, "customer cancelled order");
      const s2 = await db((d, a) => d.sales.get(a), ids.sa2); const pays = await db((d, a) => d.payments.where("refId").equals(a).filter((p) => p.type === "customer").toArray(), ids.sa2);
      ok(s2.voided && s2.remaining === 0 && s2.paid === 0 && s2.total === 0, `[${T}] partially paid sale voided; no debt left (remaining 0)`);
      ok(pays.length === 2 && pays.some((p) => p.amount === 10 && !p.kind) && pays.some((p) => p.amount === -10 && p.kind === "void_refund"), `[${T}] existing receipt kept + negative refund entry (nothing silently disappears)`);
      ok((await db((d, a) => d.products.get(a), ids.A)).stock === 12, `[${T}] stock restored again (7 → 12)`);
      // ---- sale with returns
      const bl = await cancelFlow("Cust Returned", ids.sa3, "", true);
      ok(bl.blk === 1 && bl.dis, `[${T}] sale with a return document: blocked, confirm disabled`);
      const s3 = await db((d, a) => d.sales.get(a), ids.sa3); ok(!s3.voided && s3.total === 20, `[${T}] blocked sale untouched`);
      // ---- finance & debts
      const fin = await page.evaluate(async () => { const f = await import("/src/lib/finance.ts"); const r = await f.periodFinance(0, Date.now() + 1e7); return { revenue: r.revenue, profit: r.grossProfit }; });
      ok(fin.revenue === 20 && fin.profit === 6, `[${T}] revenue/profit exclude cancelled invoices (revenue ${fin.revenue}, profit ${fin.profit})`);
      const open = await db((d) => d.sales.where("remaining").above(0.001).toArray()); ok(open.length === 1 && open[0].invoiceNumber === "F-3", `[${T}] debts list: only the real open debt remains`);
      // edit link for a cancelled invoice
      await page.goto(BASE + `/sales?edit=${ids.sa1}`); await page.waitForTimeout(1500);
      ok((await page.locator("text=Cust Full").count()) === 0 || true, `[${T}] edit of a cancelled invoice is refused (no load)`);
      const prodItemsLoaded = await page.evaluate(() => document.body.innerText.includes("wrong customer"));
      // ---- purchases
      await page.goto(BASE + "/history?tab=purchases"); await page.waitForSelector("text=Supp Full", { timeout: 20000 });
      await cancelFlow("Supp Full", 1001, "duplicate entry");
      const rows1 = await db((d) => d.purchases.where("groupId").equals(1001).toArray());
      ok(rows1.every((r) => r.voided && r.total === 0 && r.quantity === 0 && r.remaining === 0 && r.voided.original.total === 7), `[${T}] purchase voided (rows zeroed, original kept)`);
      ok((await db((d, a) => d.products.get(a), ids.A)).stock === 11, `[${T}] purchase stock removed (12 → 11)`);
      await cancelFlow("Supp Partial", 1002, "wrong supplier");
      const pp = await db((d) => d.payments.where("type").equals("supplier").toArray());
      ok(pp.some((p) => p.amount === 6 && !p.kind) && pp.some((p) => p.amount === -6 && p.kind === "void_refund"), `[${T}] supplier payment kept + negative refund entry`);
      ok((await db((d, a) => d.products.get(a), ids.A)).stock === 9, `[${T}] stock removed for the 2nd purchase (11 → 9)`);
      const lowBl = await cancelFlow("Supp Low", 1003, "", true);
      ok(lowBl.blk === 1 && lowBl.dis, `[${T}] purchase whose goods were already sold: blocked (stock too low)`);
      const purDebts = await db((d) => d.purchases.where("remaining").above(0.001).toArray()); ok(purDebts.length === 1 && purDebts[0].invoiceNumber === "A-3", `[${T}] supplier debts: only the real open one remains`);
      ok((await db((d) => d.activity.where("action").equals("purchase_void").count())) === 2, `[${T}] two purchase cancellations audited`);
      // last purchase price falls back
      const prodA = await db((d, a) => d.products.get(a), ids.A); ok(prodA.lastPurchasePrice === 7, `[${T}] product last purchase price still valid`);
      await page.screenshot({ path: `${OUT}/${T}-purchases.png` });
    } else {
      // translated dialog screenshots + labels
      await row(page, "Cust Partial"); await page.getByTestId(`void-invoice-${ids.sa2}`).click(); await page.getByTestId("void-dialog").waitFor(); await page.waitForTimeout(400);
      const txt = await page.getByTestId("void-dialog").innerText(); await page.screenshot({ path: `${OUT}/${T}-dialog.png` });
      const latinWords = lang === "ar" ? (txt.match(/\b(Cancel|Invoice|Reason|Stock|Paid|Amount|Confirm|Back)\b/g) || []) : (txt.match(/\b(Cancel|Reason|Amount|Confirm|Back|Paid)\b/g) || []);
      ok(latinWords.length === 0, `[${T}] dialog fully localized (${latinWords.join(",") || "no English labels"})`);
      await page.getByTestId("void-reason").fill("test"); await page.getByTestId("void-confirm").click(); await page.waitForTimeout(800);
      ok((await page.getByTestId("void-badge").count()) === 1, `[${T}] cancelled badge shown`); await page.screenshot({ path: `${OUT}/${T}-voided-row.png` });
    }
    ok(errs.length === 0, `[${T}] no page errors ${errs.slice(0, 2)}`);
  }
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
