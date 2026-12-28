// Real backup -> restore round trip into a CLEAN browser context. BASE=... node e2e/backup-roundtrip.e2e.cjs
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const seedAuth = async (page) => {
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    const mk = (c1, c2) => { const c = document.createElement("canvas"); c.width = 160; c.height = 160; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 160, 160); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, 160, 160); return c.toDataURL("image/jpeg", .7); };
    await db.settings.add({ companyName: "Backup Co", phone: "+212611111111", email: "b@co.ma", address: "Casablanca", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const img = mk("#e11", "#fa0");
    for (const [c, n] of [["Sauces", 7], ["Fromages", 6], ["Pains", 5]]) for (let i = 1; i <= n; i++) await db.products.add({ name: `${c}-${i}`, category: c, stock: 10 + i, unit: "kg", image: img, createdAt: i, marginNormal: 3, lastPurchasePrice: 10 + i, barcode: `R-${c}-${i}` });
  });
};
const arrangement = (page) => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-page")].map((p) => ({
  run: p.querySelector(".kt-run span")?.textContent || "", cover: p.classList.contains("kt-cover"),
  heads: [...p.querySelectorAll(".kt-head h2")].map((h) => h.textContent), groups: [...p.querySelectorAll(".kt-group h1")].map((h) => h.textContent),
  cards: [...p.querySelectorAll(".kt-card .kt-name")].map((n) => n.textContent), foot: p.querySelector(".kt-foot, .kt-footer")?.textContent || "",
  border: p.querySelector(".kt-card") ? getComputedStyle(p.querySelector(".kt-card")).borderTopWidth : "", title: p.querySelector(".kt-cover-title, .kt-ct, h1")?.textContent || "",
})));
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  // ================= context A: build a rich state =================
  const ctxA = await b.newContext({ viewport: { width: 1500, height: 1000 } });
  const A = await ctxA.newPage(); const errs = []; A.on("pageerror", (e) => errs.push(e.message)); A.on("dialog", (d) => d.accept());
  await A.goto(BASE + "/auth"); await seedAuth(A);
  await A.goto(BASE + "/catalogue-pdf"); await A.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 });
  await A.getByTestId("cat-pages-enable").click(); await A.waitForTimeout(500);
  await A.getByTestId("cat-page-add").click(); await A.waitForTimeout(300);
  await A.getByTestId("cat-page-name-0").fill("Page Promo"); await A.waitForTimeout(300);
  await A.getByTestId("cat-manage").click(); await A.waitForTimeout(400);
  await A.getByTestId("cat-product-page").first().selectOption({ index: (await A.locator("[data-testid^=cat-page-row-]").count()) }); await A.waitForTimeout(400);
  await A.getByTestId("cat-group-name").fill("ALIMENTATION"); await A.getByTestId("cat-group-add").click();
  await A.getByTestId("cat-sections").locator("div", { hasText: /Sauces/ }).first().click(); await A.waitForTimeout(200);
  await A.getByTestId("cat-group-of").selectOption({ index: 1 });
  await A.keyboard.press("Escape"); await A.waitForTimeout(400);
  await A.getByTestId("cat-card-cardBorder").selectOption("thick"); await A.getByTestId("cat-card-align").selectOption("center");
  await A.getByTestId("cat-show-price2").check(); await A.getByTestId("cat-p2-pct").fill("12"); await A.getByTestId("cat-p2-style").selectOption("badge");
  const f = A.getByTestId("cat-footer"); if (await f.count()) await f.fill("Merci de votre confiance");
  const cov = A.getByTestId("cat-cover"); if (!(await cov.isChecked())) await cov.check();
  await A.waitForTimeout(900);
  const names = await A.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const st = (await db.settings.toArray())[0]; return { n: st.catalogues?.length, id: st.activeCatalogueId, pages: st.catalogues?.[0]?.layout?.pages?.length }; });
  // a second catalogue
  await A.getByTestId("cat-new").click().catch(() => {}); await A.waitForTimeout(600);
  const arrA1 = await arrangement(A);
  const idA = await A.evaluate(async () => (await (await import("/src/lib/db.ts")).db.settings.toArray())[0].activeCatalogueId);
  // saved product report + business report configurations
  await A.goto(BASE + "/product-report"); await A.waitForSelector("[data-testid=pr-preview] .kt-page", { timeout: 40000 });
  await A.getByTestId("pr-saved").selectOption("preset:internal"); await A.getByTestId("pr-name").fill("Liste interne RT"); await A.getByTestId("pr-save").click(); await A.waitForTimeout(700);
  await A.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const st = (await db.settings.toArray())[0]; await db.settings.update(st.id, { businessReports: [{ id: "bx1", name: "Dettes RT", kind: "debts", preset: "month", from: "", to: "", mode: "summary", sort: "oldest", customer: "__all__", supplier: "__all__", product: "__all__", category: "__all__", method: "__all__", status: "__all__", direction: "__all__", invoice: "", stock: "__all__", photos: false }] }); });
  const before = await A.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const st = (await db.settings.toArray())[0];
    const sum = async (t) => { const rows = await db.table(t).toArray(); return rows.length; };
    return { settings: JSON.stringify({ catalogues: st.catalogues, active: st.activeCatalogueId, productReports: st.productReports, businessReports: st.businessReports, legacy: st.catalogueLayout }), products: await sum("products"), prodNames: (await db.products.toArray()).map((p) => p.name + "|" + p.category + "|" + p.stock + "|" + (p.image || "").length).sort().join(";") };
  });
  const backupText = await A.evaluate(async () => { const m = await import("/src/lib/backup.ts"); const blob = await m.exportBackup(); return await blob.text(); });
  fs.writeFileSync("/tmp/roundtrip-backup.json", backupText);
  ok(backupText.length > 1000, `backup exported (${(backupText.length / 1024).toFixed(0)} KB)`);
  ok(/Page Promo/.test(backupText) && /ALIMENTATION/.test(backupText) && /Liste interne RT/.test(backupText) && /Dettes RT/.test(backupText) && /Merci de votre confiance/.test(backupText), "backup file contains catalogue pages, groups, footer, saved product-report and business-report configs");
  ok(names.n >= 1 && names.pages >= 2, `source state: ${names.n} catalogue(s), ${names.pages} manual pages`);
  await ctxA.close();

  // ================= context B: clean browser, restore =================
  const ctxB = await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  const B = await ctxB.newPage(); B.on("pageerror", (e) => errs.push(e.message)); B.on("dialog", (d) => d.accept());
  await B.goto(BASE + "/auth");
  // clean environment: empty database + an admin user so the app is usable
  await B.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "Fresh", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
  });
  const empty = await B.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.count()));
  ok(empty === 0, "restore target is a clean database (0 products)");
  const navDone = B.waitForNavigation({ timeout: 60000 }).catch(() => null);
  await B.evaluate(async (text) => { const m = await import("/src/lib/backup.ts"); const file = new File([text], "trackit-backup-roundtrip.json", { type: "application/json" }); m.restoreBackup(file).catch((e) => { window.__restoreErr = String(e); }); }, backupText);
  await navDone; await B.waitForTimeout(1500);
  await B.goto(BASE + "/auth").catch(() => {}); await B.waitForTimeout(500);
  const after = await B.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const st = (await db.settings.toArray())[0];
    return { settings: JSON.stringify({ catalogues: st.catalogues, active: st.activeCatalogueId, productReports: st.productReports, businessReports: st.businessReports, legacy: st.catalogueLayout }), products: await db.products.count(), prodNames: (await db.products.toArray()).map((p) => p.name + "|" + p.category + "|" + p.stock + "|" + (p.image || "").length).sort().join(";"), company: st.companyName };
  });
  ok(after.products === before.products && after.prodNames === before.prodNames, `products restored exactly (${after.products}, names/categories/stock/image sizes identical)`);
  ok(after.company === "Backup Co", "company settings restored");
  ok(after.settings === before.settings, "catalogues, pages, groups, card settings, footer, cover, saved product reports and business reports are byte-identical after restore");
  // the restored catalogue renders the same arrangement
  await B.evaluate(async (id) => { const { db } = await import("/src/lib/db.ts"); const st = (await db.settings.toArray())[0]; await db.settings.update(st.id, { activeCatalogueId: id }); }, idA);
  const uid2 = await B.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const u = (await db.users.toArray()).find((x) => x.role === "admin"); sessionStorage.setItem("app_session_user_id", String(u.id)); localStorage.setItem("app_remember_user_id", String(u.id)); return u.id; });
  await B.goto(BASE + "/catalogue-pdf"); await B.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 }); await B.waitForTimeout(800);
  const arrB1 = await arrangement(B);
  ok(JSON.stringify(arrB1) === JSON.stringify(arrA1), `restored catalogue preview identical to the original (${arrB1.length} pages, same cards, headings, groups, page names)`);
  await B.goto(BASE + "/product-report"); await B.waitForSelector("[data-testid=pr-saved]", { timeout: 40000 }); await B.waitForTimeout(800);
  ok((await B.$$eval("[data-testid=pr-saved] option", (e) => e.map((x) => x.textContent))).includes("Liste interne RT"), "saved product-report configuration is available after restore");
  await B.goto(BASE + "/profits"); await B.waitForTimeout(1200);
  await B.getByRole("button", { name: "PDF" }).first().click(); await B.waitForTimeout(800);
  ok((await B.$$eval("[data-testid=rep-saved] option", (e) => e.map((x) => x.textContent))).includes("Dettes RT"), "saved business-report configuration is available after restore");
  // activity log: restore is logged as administrative activity, not as a commercial operation
  const act = await B.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return (await db.activity.toArray()).map((a) => a.action); });
  ok(act.includes("restore"), "restore recorded in the audit/activity log");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
