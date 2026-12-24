// Real Expenses UI: create, history, report, profit — counted exactly once. BASE=... node e2e/expenses.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 1, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const d = new Date(); d.setDate(10); d.setHours(12, 0, 0, 0);
    await db.sales.add({ date: d.getTime(), items: [], total: 100, paid: 100, remaining: 0, profit: 20, invoiceNumber: "S-000001", paymentMethod: "cash" });
  });
  await page.goto(BASE + "/expenses"); await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "New expense" }).first().click();
  const dlg = page.locator('[role="dialog"]'); await dlg.waitFor();
  await dlg.getByPlaceholder("e.g. Electricity bill").fill("Shop rent December");
  await dlg.getByPlaceholder("0.00").fill("12.5");
  await dlg.locator('[role="combobox"]').first().click(); await page.getByRole("option", { name: "Rent", exact: true }).click();
  const now = new Date(); const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  await dlg.locator("button:has(svg.lucide-calendar)").click();
  await page.locator('input[type="date"]').fill(`${ym}-10`); await page.waitForTimeout(200);
  await dlg.locator("h2").first().click({ force: true }).catch(() => {}); await page.waitForTimeout(300);
  await dlg.getByRole("button", { name: "Bank transfer", exact: true }).click();
  await dlg.getByPlaceholder("Additional note").fill("paid by wire");
  await dlg.getByRole("button", { name: "Save", exact: true }).dblclick().catch(() => {}); // double click must not duplicate
  await page.waitForTimeout(1000);
  const rows = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.expenses.toArray()));
  ok(rows.length === 1, "exactly ONE expense saved (double click safe)");
  const e = rows[0] || {};
  ok(e.description === "Shop rent December" && e.amount === 12.5 && e.category === "Rent" && e.paymentMethod === "transfer" && e.note === "paid by wire", "description / amount / category / method / note saved");
  const day = new Date(e.date); ok(day.getDate() === 10 && day.getMonth() === now.getMonth(), "selected date (the 10th) saved, not shifted: " + day.toISOString());
  const list = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  ok(list.includes("Shop rent December") && list.includes("12.50"), "expense visible in the history list");
  // report
  const rep = await page.evaluate(async () => {
    const { ensureSettings } = await import("/src/lib/db.ts"); const r = await import("/src/lib/reports-filtered.ts"); const prev = await import("/src/lib/invoice-preview.ts");
    let last = ""; prev.onInvoicePreview((p) => { const d = document.createElement("div"); d.innerHTML = p.html; last = d.textContent.replace(/\s+/g, " "); });
    await r.showFilteredReport(await ensureSettings(), "en", "expenses", {}); return last;
  });
  ok(rep.includes("Shop rent December") && rep.includes("12.50") && rep.includes("Rent"), "expense report lists it with total 12.50");
  ok((rep.match(/Shop rent December/g) || []).length === 1, "report lists the expense once");
  // profit: gross 20 - expense 12.5 = 7.5
  await page.goto(BASE + "/profits"); await page.waitForTimeout(1500);
  const t = async (id) => (await page.getByTestId(id).innerText()).replace(/\s+/g, "");
  ok((await t("pf-expenses")).includes("12.50") && !(await t("pf-expenses")).includes("25.00"), "Profits page counts the expense exactly once: " + await t("pf-expenses"));
  ok((await t("pf-net")).includes("7.50"), "net profit = 20 - 12.5 = 7.50: " + await t("pf-net"));
  // edit keeps one record and the same count
  await page.goto(BASE + "/expenses"); await page.waitForTimeout(1000);
  await page.getByRole("button", { name: /Edit|تعديل|Modifier/i }).first().click().catch(async () => { await page.locator("button svg.lucide-pencil, button svg.lucide-edit").first().click(); });
  await page.waitForTimeout(500);
  const dateVal = await page.locator('[role="dialog"] button:has(svg.lucide-calendar)').getAttribute("title");
  ok(dateVal === `${ym}-10`, "edit dialog shows the same date (no timezone shift): " + dateVal);
  await page.keyboard.press("Escape");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
