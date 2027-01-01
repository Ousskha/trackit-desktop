// Backup/restore with SEVERAL catalogues (languages, pages, groups) into a clean database. BASE=... node e2e/backup-multi-catalogue.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const boot = async (P, company) => { await P.goto(BASE + "/auth"); await P.evaluate(async (company) => {
  const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
  await db.settings.add({ companyName: company, currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
  localStorage.setItem("app_lang", "fr"); const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
  sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid)); }, company); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const errs = [];
  const A = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); A.on("pageerror", (e) => errs.push(e.message)); A.on("dialog", (d) => d.accept());
  await boot(A, "Multi Co");
  const before = await A.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts");
    for (let i = 1; i <= 6; i++) await db.products.add({ name: "P" + i, category: i % 2 ? "A" : "B", stock: 10 + i, unit: "kg", createdAt: i, marginNormal: 3, lastPurchasePrice: 5 + i });
    const st = (await db.settings.toArray())[0]; const now = Date.now();
    const cats = [
      { id: "c1", name: "Clients WhatsApp", description: "prix vente", lang: "ar", createdAt: now, updatedAt: now, layout: { style: { cols: 4, theme: "orange", cover: true, title: "كتالوغ", show: { qty: true, low: true } }, pagesEnabled: true, pages: [{ id: "pg1", name: "Page A", keys: [] }, { id: "pg2", name: "Page B", keys: [] }] } },
      { id: "c2", name: "Internal", description: "", lang: "fr", createdAt: now, updatedAt: now, layout: { style: { cols: 2, theme: "orange", cover: false, show: { cost: true, qty: true } }, groups: [{ id: "g1", name: "Main", members: ["A", "B"] }] } },
      { id: "c3", name: "English list", description: "x", lang: "en", createdAt: now, updatedAt: now, layout: { style: { cols: 3, p2Pct: 15, show: { price2: true } } } },
    ];
    await db.settings.update(st.id, { catalogues: cats, activeCatalogueId: "c2" });
    const s2 = (await db.settings.toArray())[0]; const m = await import("/src/lib/backup.ts"); const text = await (await m.exportBackup()).text();
    return { cats: JSON.stringify(s2.catalogues), active: s2.activeCatalogueId, text };
  });
  const B = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); B.on("pageerror", (e) => errs.push(e.message)); B.on("dialog", (d) => d.accept());
  await boot(B, "Fresh");
  ok((await B.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.count()))) === 0, "restore target is clean");
  const nav = B.waitForNavigation({ timeout: 60000 }).catch(() => null);
  await B.evaluate(async (text) => { const m = await import("/src/lib/backup.ts"); m.restoreBackup(new File([text], "b.json", { type: "application/json" })).catch((e) => { window.__e = String(e); }); }, before.text);
  await nav; await B.waitForTimeout(1500); await B.goto(BASE + "/auth").catch(() => {}); await B.waitForTimeout(500);
  const after = await B.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const s = (await db.settings.toArray())[0]; return { cats: JSON.stringify(s.catalogues), active: s.activeCatalogueId, n: await db.products.count(), company: s.companyName }; });
  ok(after.n === 6 && after.company === "Multi Co", "products and company restored");
  ok(after.cats === before.cats, "all 3 catalogues (languages, pages, groups, card settings) are byte-identical after restore");
  ok(after.active === "c2", "active catalogue is restored (c2)");
  await B.goto(BASE + "/catalogue-pdf"); await B.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 });
  const names = await B.evaluate(() => document.body.innerText);
  ok(/Internal/.test(names), "restored active catalogue 'Internal' is the one opened in the catalogue page");
  ok((await B.locator("[data-testid=cat-preview] .kt-card").count()) === 6, "preview renders the 6 restored products");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
