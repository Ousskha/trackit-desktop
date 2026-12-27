// Catalogue builder end-to-end: mixed categories, individually selected products, reordered sections, custom section, images, prices, style controls, real PDF export. BASE=... [OUT=dir] node e2e/catalogue-builder.e2e.cjs
const { chromium } = require("playwright"); const fs = require("fs"); const { execSync } = require("child_process");
const BASE = process.env.BASE || "http://localhost:5199"; const OUT = process.env.OUT || "/tmp/cat-builder"; fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const FR = ["Sauces", "Fromages", "Produits de boulangerie", "Barquettes aluminium", "Emballages plastiques", "Papiers d'emballage", "Sacs kraft", "Boissons (hors catalogue)"];
const AR = ["صلصات", "أجبان", "منتجات المخبزة", "علب الألمنيوم", "أغلفة بلاستيكية", "أوراق التغليف", "أكياس كرافت", "مشروبات (خارج الكتالوج)"];
const run = async (b, lang) => {
  const cats = lang === "ar" ? AR : FR; const T = lang;
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  await page.evaluate(async ({ cats, lang }) => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    const img = (h, shape) => { const c = document.createElement("canvas"); c.width = c.height = 400; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 400, 400); x.fillStyle = `hsl(${h} 65% 55%)`; if (shape) { x.beginPath(); x.arc(200, 200, 140, 0, 7); x.fill(); } else x.fillRect(90, 60, 220, 280); return c.toDataURL("image/jpeg", .85); };
    await db.settings.add({ companyName: lang === "ar" ? "شركة الأطلس" : "Atlas Distribution", currency: lang === "ar" ? "د.م." : "DH", language: lang, phone: "05 22 00 00 00", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    for (const [ci, c] of cats.entries()) { await db.categories.add({ name: c, createdAt: ci }); for (let k = 1; k <= 6; k++) await db.products.add({ name: `${c.split(" ")[0]} produit ${k}`, category: c, unit: k % 2 ? "Carton" : "Pce", stock: 50, createdAt: ci * 10 + k, marginNormal: 2 + k, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 10 + ci, lastPurchasePrice: 10 + ci, image: k === 6 ? undefined : img((ci * 40 + k * 17) % 360, k % 2) }); }
  }, { cats, lang });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-head", { timeout: 40000 });
  await page.getByRole("button", { name: lang === "ar" ? "العربية" : "Français" }).first().click(); await page.waitForTimeout(400);
  const heads = () => page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] .kt-head h2")].map((e) => e.textContent));
  const prev = () => page.evaluate(() => document.querySelector("[data-testid=cat-preview]").textContent);
  // 1) pick only 7 categories (exclude the 8th)
  await page.getByRole("button", { name: lang === "ar" ? "أصناف محددة" : /Catégories choisies|Choisir|Sélection/i }).first().click().catch(async () => { await page.locator("button", { hasText: /محددة|Sélection|choisies|Selected/i }).first().click(); });
  await page.waitForTimeout(300);
  for (const c of cats.slice(0, 7)) await page.locator('[data-testid="cat-chips"] button', { hasText: c }).first().click();
  await page.waitForTimeout(500);
  ok((await heads()).length === 7 && !(await prev()).includes(cats[7].split(" ")[0] + " produit"), `[${T}] only the 7 selected categories are in the catalogue (8th left out)`);
  // 2) reorder sections to the requested order
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  const sec = page.getByTestId("cat-sections");
  for (let i = 0; i < 7; i++) {
    const name = cats[i];
    for (let guard = 0; guard < 10; guard++) {
      const order = await page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-sections] > div, [data-testid=cat-sections] li")].map((e) => e.textContent));
      const pos = order.findIndex((t) => t.startsWith(name)); if (pos <= i || pos < 0) break;
      await sec.locator("div", { hasText: new RegExp("^" + name.replace(/[()]/g, "\\$&")) }).first().locator('button[aria-label="up"]').click(); await page.waitForTimeout(120);
    }
  }
  await page.waitForTimeout(400);
  const h1 = await heads(); ok(JSON.stringify(h1) === JSON.stringify(cats.slice(0, 7)), `[${T}] sections follow the user's order: ${h1.join(" | ")}`);
  // 3) select individual products: exclude 3 from the first section
  await sec.locator("div", { hasText: new RegExp("^" + cats[0]) }).first().click();
  const boxes = page.getByTestId("cat-products").locator("input[type=checkbox]"); const n = await boxes.count();
  for (let i = 0; i < 3; i++) await boxes.nth(i).uncheck(); await page.waitForTimeout(400);
  const t1 = await prev(); const firstKey = cats[0].split(" ")[0] + " produit";
  const present = [1, 2, 3, 4, 5, 6].filter((k) => t1.includes(`${firstKey} ${k}`)).length;
  ok(n >= 6 && present === 3, `[${T}] only 3 of 6 products of the first section remain (excluded without deleting)`);
  const dbCount = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.count()));
  ok(dbCount === 48, `[${T}] no product deleted from the database (${dbCount}/48)`);
  // 4) custom section + move a product into it (database category untouched)
  await page.getByPlaceholder(lang === "ar" ? /اسم القسم/ : /Nom de la section/).fill(lang === "ar" ? "عروض خاصة" : "Offres spéciales");
  await page.getByRole("button", { name: lang === "ar" ? "قسم جديد" : "Nouvelle section" }).click(); await page.waitForTimeout(300);
  await sec.locator("div", { hasText: new RegExp("^" + cats[6].split(" ")[0]) }).first().click();
  const row = page.getByTestId("cat-products").locator("div", { hasText: cats[6].split(" ")[0] + " produit 1" }).first();
  await row.locator("[role=combobox]").click(); await page.getByRole("option", { name: lang === "ar" ? "عروض خاصة" : "Offres spéciales" }).click(); await page.waitForTimeout(500);
  const h2 = await heads(); ok(h2.includes(lang === "ar" ? "عروض خاصة" : "Offres spéciales"), `[${T}] custom section created & shown: ${h2.join(" | ")}`);
  const cat1 = await page.evaluate(async (nm) => (await (await import("/src/lib/db.ts")).db.products.filter((p) => p.name === nm).first()).category, cats[6].split(" ")[0] + " produit 1");
  ok(cat1 === cats[6], `[${T}] the moved product keeps its real category in the database`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  // 5) style controls
  const title = lang === "ar" ? "مواد استهلاكية وتغليف" : "MATIÈRES CONSOMMABLES & EMBALLAGES";
  await page.getByTestId("cat-title").fill(title); await page.getByTestId("cat-subtitle").fill(lang === "ar" ? "قائمة الأثمنة" : "Tarifs professionnels 2026");
  await page.getByTestId("cat-cols").getByRole("button", { name: "4", exact: true }).click();
  await page.getByRole("button", { name: lang === "ar" ? "أفقي" : "Paysage" }).click();
  await page.getByTestId("cat-show-unit").uncheck(); await page.waitForTimeout(700);
  const pv = await prev();
  ok(pv.includes(title) && pv.includes(lang === "ar" ? "قائمة الأثمنة" : "Tarifs professionnels 2026"), `[${T}] title and subtitle appear in the preview`);
  const geom = await page.evaluate(() => { const p = document.querySelector("[data-page]"); const r = p.getBoundingClientRect(); const row = document.querySelector("[data-testid=cat-preview] .kt-row:not(.part)"); return { ratio: r.width / r.height, cols: getComputedStyle(row).gridTemplateColumns.split(" ").length, unit: !!document.querySelector("[data-testid=cat-preview] .kt-price em") }; });
  ok(geom.ratio > 1.3 && geom.cols === 4 && !geom.unit, `[${T}] landscape page, 4 products per row, unit hidden (${JSON.stringify(geom)})`);
  const clip = await page.evaluate(() => { const bad = []; document.querySelectorAll("[data-testid=cat-preview] [data-page]").forEach((pg, i) => { const pr = pg.getBoundingClientRect(); pg.querySelectorAll(".kt-card").forEach((c) => { const r = c.getBoundingClientRect(); if (r.bottom > pr.bottom - 2 || r.right > pr.right + 1) bad.push("p" + i + " card outside"); const im = c.querySelector("img"); if (im && !im.complete) bad.push("img not loaded"); if (im && im.naturalWidth === 0) bad.push("broken image"); }); pg.querySelectorAll(".kt-name").forEach((n) => { if (n.scrollHeight > n.clientHeight + 1) bad.push("name clipped"); }); pg.querySelectorAll(".kt-price").forEach((n) => { if (n.scrollWidth > n.clientWidth + 1) bad.push("price clipped"); }); }); return bad; });
  ok(clip.length === 0, `[${T}] no clipped names/prices, no broken images, nothing outside the page ${JSON.stringify(clip.slice(0, 3))}`);
  await page.screenshot({ path: `${OUT}/${T}-builder.png`, fullPage: true });
  const pages = await page.locator("[data-page]").count();
  // 6) real export
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("cat-pdf").click()]);
  const pdf = `${OUT}/${T}.pdf`; await dl.saveAs(pdf);
  let np, sz, havePoppler = true;
  try { const info = execSync(`pdfinfo "${pdf}"`, { stdio: ["ignore", "pipe", "ignore"] }).toString(); np = +/Pages:\s+(\d+)/.exec(info)[1]; sz = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info); }
  catch { // no poppler (Windows runner): read the page tree straight from the PDF bytes
    havePoppler = false; const raw = fs.readFileSync(pdf).toString("latin1"); np = (raw.match(/\/Type\s*\/Page[^s]/g) || []).length; const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(raw); sz = [null, mb[1], mb[2]]; }
  ok(np === pages, `[${T}] PDF pages (${np}) == preview pages (${pages})`);
  ok(+sz[1] > +sz[2] && Math.abs(+sz[1] - 841.9) < 3, `[${T}] PDF is A4 landscape (${sz[1]}x${sz[2]} pt)`);
  if (havePoppler) { execSync(`pdftoppm -r 70 -png -f 2 -l 2 "${pdf}" "${OUT}/pdf-${T}"`); execSync(`pdftoppm -r 70 -png -f 1 -l 1 "${pdf}" "${OUT}/pdfcover-${T}"`); }
  ok(errs.length === 0, `[${T}] no page errors ${errs.slice(0, 2)}`);
  // persistence of the arrangement
  await page.reload(); await page.waitForSelector("[data-testid=cat-preview] .kt-head", { timeout: 30000 }); await page.waitForTimeout(800);
  ok((await prev()).includes(title), `[${T}] style & arrangement survive reload`);
};
(async () => { const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); await run(b, "fr"); await run(b, "ar"); console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0); })();
