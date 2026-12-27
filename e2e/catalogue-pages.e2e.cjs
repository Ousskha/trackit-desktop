// Independent pages, groups, advanced cards, notes, widow rule. BASE=... node e2e/catalogue-pages.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    const mk = (c1, c2) => { const c = document.createElement("canvas"); c.width = 200; c.height = 200; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 200, 200); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, 200, 200); return c.toDataURL("image/jpeg", .8); };
    await db.settings.add({ companyName: "T", phone: "+212600000000", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const img = mk("#e11", "#fa0");
    for (const [c, n] of [["Sauces", 7], ["Fromages", 6], ["Pains", 5]]) for (let i = 1; i <= n; i++) await db.products.add({ name: `${c}-${i}`, category: c, stock: 10, unit: "kg", image: img, createdAt: i, marginNormal: 3, lastPurchasePrice: 10 + i });
  });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 });
  await page.getByTestId("cat-cover").uncheck().catch(() => {});
  await page.waitForTimeout(500);
  const prev = () => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-page:not(.kt-cover)")].map((p) => ({ id: p.getAttribute("data-mpage"), run: p.querySelector(".kt-run span")?.textContent, cards: [...p.querySelectorAll(".kt-card")].map((c) => c.querySelector(".kt-name")?.textContent), heads: [...p.querySelectorAll(".kt-head h2")].map((h) => h.textContent) })));
  const cardsTotal = async () => (await prev()).reduce((n, p) => n + p.cards.length, 0);
  const auto = await prev(); const total0 = await cardsTotal();
  ok(total0 === 18 && auto.length >= 2, `automatic pagination: ${auto.length} pages, ${total0} cards`);
  // 1. enable manual pages
  await page.getByTestId("cat-pages-enable").click(); await page.waitForTimeout(600);
  let pv = await prev();
  const nPages = await page.locator("[data-testid^=cat-page-row-]").count();
  ok(nPages === auto.length && pv.length === auto.length && JSON.stringify(pv.map((p) => p.cards)) === JSON.stringify(auto.map((p) => p.cards)), `manual pages snapshot keeps the exact arrangement (${nPages} pages)`);
  ok(pv.every((p) => p.run.includes("Page ")), "page names appear in the page header");
  // 2. empty page: listed, not printed
  await page.getByTestId("cat-page-add").click(); await page.waitForTimeout(500);
  ok((await page.getByTestId(`cat-page-count-${nPages}`).textContent()).includes("vide"), "empty page is listed as empty");
  pv = await prev(); ok(pv.length === auto.length, "an empty page is not printed (no blank sheet)");
  // 3. rename
  await page.getByTestId("cat-page-name-0").fill("Promo Ramadan"); await page.waitForTimeout(500);
  pv = await prev(); ok(pv[0].run.includes("Promo Ramadan"), "renamed page shows its new name: " + pv[0].run);
  // 4. move a product to the empty page via the manager
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(500);
  await page.getByTestId("cat-product-page").first().selectOption({ index: nPages + 1 }); await page.waitForTimeout(500);
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  pv = await prev(); ok(pv.length === auto.length + 1 && pv[pv.length - 1].cards.length === 1, "moving a product to the empty page makes it printed with that product: " + JSON.stringify(pv.map((p) => p.cards.length)));
  const movedName = pv[pv.length - 1].cards[0];
  ok((await cardsTotal()) === total0, "no product lost or duplicated after the move");
  // 5. move page up (last -> before previous)
  const lastIdx = (await page.locator("[data-testid^=cat-page-row-]").count()) - 1;
  await page.getByTestId(`cat-page-up-${lastIdx}`).click(); await page.waitForTimeout(500);
  pv = await prev(); ok(pv[pv.length - 2].cards.includes(movedName), "page reordering moves the page in the preview");
  // 6. section -> page
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-sections").locator("div", { hasText: /Pains/ }).first().click(); await page.waitForTimeout(300);
  await page.getByTestId("cat-section-page").selectOption({ index: 1 }); await page.waitForTimeout(500);
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  pv = await prev(); ok(pv.filter((p) => p.run.includes("Promo Ramadan")).flatMap((p) => p.cards).filter((n) => /Pains/.test(n)).length === 5, "whole section moved to a chosen page " + JSON.stringify(pv.map((p) => [p.run, p.cards.join(",")])));
  ok((await cardsTotal()) === total0, "section move keeps every product exactly once");
  // 7. delete a page: products go to previous page
  const before = await page.locator("[data-testid^=cat-page-row-]").count();
  await page.getByTestId("cat-page-del-1").click(); await page.waitForTimeout(500);
  ok((await page.locator("[data-testid^=cat-page-row-]").count()) === before - 1 && (await cardsTotal()) === total0, "deleting a page re-homes its products (none deleted)");
  const dbCats = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return (await db.products.toArray()).map((p) => p.category).sort().join(); });
  ok(dbCats === "Fromages,Fromages,Fromages,Fromages,Fromages,Fromages,Pains,Pains,Pains,Pains,Pains,Sauces,Sauces,Sauces,Sauces,Sauces,Sauces,Sauces", "database categories untouched by page operations");
  // 8. drag & drop a card to another page
  pv = await prev();
  const srcName = pv[pv.length - 1].cards[pv[pv.length - 1].cards.length - 1];
  const ctr = (sel, nm) => page.evaluate(([sel, nm]) => { const e = [...document.querySelectorAll(sel)].find((c) => !nm || c.querySelector(".kt-name")?.textContent === nm); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left }; }, [sel, nm]);
  const a = await ctr("[data-testid=cat-preview] .kt-dnd[data-pid]", srcName);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 12, a.y + 12, { steps: 4 });
  const t = await ctr(`[data-testid=cat-preview] [data-mpage="${pv[0].id}"] .kt-dnd[data-pid]`);
  await page.mouse.move(t.x - 20, t.y, { steps: 12 }); await page.waitForTimeout(300); await page.mouse.up(); await page.waitForTimeout(700);
  pv = await prev(); ok(pv[0].cards.includes(srcName) && (await cardsTotal()) === total0, `drag & drop moves a card to another page (${srcName}) ` + JSON.stringify(pv.map((p) => [p.id, p.cards.join(",")])));
  // 9. persistence
  await page.waitForTimeout(800); await page.reload(); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 }); await page.waitForTimeout(600);
  const pv2 = await prev(); ok(JSON.stringify(pv2.map((p) => p.cards)) === JSON.stringify(pv.map((p) => p.cards)) && pv2[0].run.includes("Promo Ramadan"), "pages, names and product order persist after reload");
  // 10. main category (group)
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-group-name").fill("ALIMENTATION"); await page.getByTestId("cat-group-add").click();
  for (const nm of ["Sauces", "Fromages"]) {
    await page.getByTestId("cat-sections").locator("div", { hasText: new RegExp(nm) }).first().click(); await page.waitForTimeout(250);
    await page.getByTestId("cat-group-of").selectOption({ index: 1 });
  }
  await page.keyboard.press("Escape"); await page.waitForTimeout(600);
  const g = await page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-group h1")].map((e) => e.textContent));
  ok(g.length >= 1 && g.every((t) => t === "ALIMENTATION"), "main-category banner shown above its sections: " + JSON.stringify(g));
  ok((await page.evaluate(() => document.querySelectorAll("[data-testid=cat-preview] .kt-head.sub").length)) >= 2, "sections under a main category use the sub-heading style");
  // 11. advanced card
  await page.getByTestId("cat-pages-disable").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-card-cardBorder").selectOption("thick"); await page.getByTestId("cat-card-align").selectOption("center"); await page.getByTestId("cat-card-fit").selectOption("cover"); await page.getByTestId("cat-card-cardBg").selectOption("white");
  await page.waitForTimeout(600);
  const cs = await page.evaluate(() => { const c = document.querySelector("[data-testid=cat-preview] .kt-card"); const n = c.querySelector(".kt-name"); return { bw: parseFloat(getComputedStyle(c).borderTopWidth), al: getComputedStyle(n).textAlign, fit: getComputedStyle(c.querySelector(".kt-img img")).objectFit, bg: getComputedStyle(c).backgroundColor }; });
  ok(cs.bw > 3 && cs.al === "center" && cs.fit === "cover" && /255, 255, 255/.test(cs.bg), "card design: thick border, centered text, cover fit, white background " + JSON.stringify(cs));
  // section override (Pains thin / contain)
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-sections").locator("div", { hasText: /Pains/ }).first().click(); await page.waitForTimeout(250);
  await page.getByTestId("cat-sec-border").selectOption("none"); await page.getByTestId("cat-sec-fit").selectOption("contain");
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  const ov = await page.evaluate(() => { const bw = (n) => { const c = [...document.querySelectorAll("[data-testid=cat-preview] .kt-card")].find((x) => x.querySelector(".kt-name").textContent.startsWith(n)); return parseFloat(getComputedStyle(c).borderTopWidth); }; return { pains: bw("Pains"), sauces: bw("Sauces") }; });
  ok(ov.pains === 0 && ov.sauces > 3, "section-level override changes only that section " + JSON.stringify(ov));
  // 12. note / description
  await page.getByTestId("cat-show-desc").check(); await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-sections").locator("div", { hasText: /Sauces/ }).first().click(); await page.waitForTimeout(250);
  await page.getByTestId("cat-note").first().fill("Bouteille 1 L"); await page.keyboard.press("Escape"); await page.waitForTimeout(600);
  ok((await page.evaluate(() => document.querySelector("[data-testid=cat-preview]").textContent)).includes("Bouteille 1 L"), "catalogue-only note appears under the product");
  const prodNote = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return (await db.products.toArray()).some((p) => "note" in p || "description" in p); });
  ok(!prodNote, "the note is stored in the catalogue layout, not on the product");
  // 13. widow rule sweep
  const wid = await page.evaluate(async () => {
    const m = await import("/src/lib/catalogue/model.ts");
    const bad = [];
    for (const cols of [2, 3, 4, 5]) for (const n of [1, 2, 3, 5, 7, 9, 11, 13, 17, 19, 23, 26, 31, 40]) for (const extra of [0, 4, 9]) {
      const geo = m.geometry({ cols, show: { cost: false } });
      const mk = (c, k) => ({ key: c, category: c, items: Array.from({ length: k }, (_, i) => ({ id: c + i, name: c + i, price: 5 })) });
      const secs = [mk("A", n), ...(extra ? [mk("B", extra)] : [])];
      const pages = m.paginate(secs, geo, []);
      const last = pages[pages.length - 1]; const li = last.blocks.filter((b) => b.kind === "row").reduce((a, b) => a + b.items.length, 0);
      if (pages.length > 1 && li < 2 && n + extra > 1) bad.push({ cols, n, extra, li });
      const cnt = pages.flatMap((p) => p.blocks).filter((b) => b.kind === "row").reduce((a, b) => a + b.items.length, 0);
      if (cnt !== n + extra) bad.push({ lost: true, cols, n, extra });
    }
    return bad;
  });
  ok(wid.length === 0, "widow rule: the last page never holds a single lone product; no product lost " + JSON.stringify(wid.slice(0, 3)));
  // 14. PDF == preview
  const np = await page.locator("[data-testid=cat-preview] .kt-page").count();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("cat-pdf").click()]);
  await dl.saveAs("/tmp/pages.pdf");
  const bytes = require("fs").readFileSync("/tmp/pages.pdf").toString("latin1"); const n = (bytes.match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(n === np, `PDF pages (${n}) == preview pages (${np})`);
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
