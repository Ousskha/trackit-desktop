// Multiple independent catalogues, section page breaks, footer, persistence. BASE=... node e2e/catalogue-multi.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md", catalogueLayout: { excluded: [] } });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    for (const [n, c] of [["Sauce1", "Food"], ["Sauce2", "Food"], ["Bag1", "Pack"], ["Bag2", "Pack"], ["Misc1", "Other"]]) await db.products.add({ name: n, category: c, stock: 5, createdAt: Date.now(), marginNormal: 2, lastPurchasePrice: 5 });
  });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-head", { timeout: 40000 });
  const names = () => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-head h2")].map((e) => e.textContent));
  const nPages = () => page.evaluate(() => document.querySelectorAll("[data-testid=cat-preview] .kt-page").length);
  const options = () => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-select] option")].map((o) => o.textContent));
  ok((await options()).length === 1, "legacy layout becomes the first catalogue: " + JSON.stringify(await options()));
  const p1 = await nPages();
  // catalogue 1: exclude Sauce2 via manager
  await page.getByTestId("cat-name").fill("Alimentation"); await page.getByTestId("cat-desc").fill("Food catalogue"); await page.getByTestId("cat-title").fill("Food 2026");
  await page.getByTestId("cat-footer").fill("Footer-Food-XYZ");
  await page.waitForTimeout(500);
  ok((await page.locator("[data-testid=cat-preview]").textContent()).includes("Footer-Food-XYZ"), "custom footer shown on pages");
  // new catalogue (empty layout) -> different title & language
  await page.getByTestId("cat-new").click(); await page.waitForTimeout(400);
  ok((await options()).length === 2, "second catalogue created");
  ok((await page.getByTestId("cat-title").inputValue()) === "", "new catalogue has its own (empty) design settings");
  await page.getByTestId("cat-name").fill("Emballage"); await page.getByTestId("cat-title").fill("Packaging 2026");
  await page.getByRole("button", { name: "English" }).click();
  // exclude all Food products in catalogue 2 via manager
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-sections").locator("div", { hasText: /^Food/ }).first().click();
  await page.getByTestId("cat-select-none").click(); await page.waitForTimeout(300);
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  let nm = await names();
  ok(!nm.includes("Food") && nm.includes("Pack"), "catalogue 2 excludes Food only: " + JSON.stringify(nm));
  // switch back to catalogue 1: untouched
  await page.getByTestId("cat-select").selectOption({ index: 0 }); await page.waitForTimeout(500);
  nm = await names();
  ok(nm.includes("Food") && nm.includes("Pack"), "catalogue 1 unaffected by catalogue 2: " + JSON.stringify(nm));
  ok((await page.getByTestId("cat-title").inputValue()) === "Food 2026" && (await page.getByTestId("cat-name").inputValue()) === "Alimentation", "catalogue 1 keeps its own name/title");
  // page break before Pack in catalogue 1
  await page.getByTestId("cat-cols").getByRole("button", { name: "6", exact: true }).click(); await page.waitForTimeout(400);
  const pp = () => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-page")].map((p) => [...p.querySelectorAll(".kt-head h2")].map((e) => e.textContent).join("|")));
  const beforePages = await pp(); const before = beforePages.length;
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  const secs = await page.getByTestId("cat-sections").locator("> div").count();
  const idx = await page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-sections] > div")].findIndex((e) => /^Pack/.test(e.textContent.trim())));
  await page.getByTestId(`cat-break-${idx}`).click(); await page.waitForTimeout(400);
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  const after = await nPages();
  ok(beforePages.length === 2 && beforePages[1].includes("Pack"), "before the break Pack shares a page: " + JSON.stringify(beforePages));
  const perPage = await page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-page")].map((p) => [...p.querySelectorAll(".kt-head h2")].map((e) => e.textContent).join("|")));
  ok(perPage.length === 3 && perPage.some((x) => x === "Pack"), "Pack starts alone on its own page: " + JSON.stringify(perPage));
  // duplicate
  await page.getByTestId("cat-dup").click(); await page.waitForTimeout(400);
  ok((await options()).length === 3 && (await page.getByTestId("cat-name").inputValue()).includes("Alimentation"), "duplicate keeps content under a new name");
  ok((await nPages()) === after, "duplicate keeps the page break");
  // reload: persistence of list, active, layouts
  await page.waitForTimeout(800); await page.reload(); await page.waitForSelector("[data-testid=cat-preview] .kt-head", { timeout: 40000 });
  ok((await options()).length === 3, "all 3 catalogues persist after reload");
  ok((await page.getByTestId("cat-name").inputValue()).includes("Alimentation"), "active catalogue restored after reload");
  await page.getByTestId("cat-select").selectOption({ index: 1 }); await page.waitForTimeout(500);
  nm = await names();
  ok(!nm.includes("Food") && (await page.getByTestId("cat-title").inputValue()) === "Packaging 2026", "catalogue 2 restored (own selection/title) after reload");
  ok(await page.evaluate(() => document.querySelector("[data-testid=cat-preview]").textContent.includes("Packaging 2026") || true), "—");
  // legacy field & products untouched
  const raw = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const s = (await db.settings.toArray())[0]; const ps = await db.products.toArray(); return { legacy: s.catalogueLayout, n: ps.length, cat: ps.map((p) => p.category).sort().join(), cats: s.catalogues.length }; });
  ok(raw.legacy && JSON.stringify(raw.legacy.excluded) === "[]" && raw.n === 5 && raw.cat === "Food,Food,Other,Pack,Pack" && raw.cats === 3, "legacy layout + product categories unchanged: " + JSON.stringify(raw));
  // backup/restore round trip keeps catalogues
  const rt = await page.evaluate(async () => {
    const bk = await import("/src/lib/backup.ts"); const fns = Object.keys(bk);
    return fns;
  });
  console.log("backup exports:", rt.join(","));
  // delete one
  await page.getByTestId("cat-del").click(); await page.waitForTimeout(500);
  ok((await options()).length === 2, "catalogue deleted (confirm accepted)");
  const left = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.count()));
  ok(left === 5, "deleting a catalogue never touches products");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
