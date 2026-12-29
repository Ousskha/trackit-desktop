// Product Report (Phase 2). BASE=... node e2e/product-report.e2e.cjs
const { chromium } = require("playwright");
const fs = require("fs");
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
    await db.settings.add({ companyName: "Test Co", phone: "+212600000000", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const img = mk("#e11", "#fa0");
    const rows = [["S1", "Sauces", 10, 3, 20], ["S2", "Sauces", 25, 5, 2], ["S3", "Sauces", 5, 2, 0], ["F1", "Fromages", 40, 10, 8], ["F2", "Fromages", 15, 5, 0], ["P1", "Pains", 3, 1, 100], ["P2", "Pains", 1, 1, 3], ["N1", "", 8, 2, 9]];
    for (const [n, c, cost, mg, st] of rows) await db.products.add({ name: n, category: c, stock: st, unit: "kg", image: img, createdAt: 1, marginNormal: mg, lastPurchasePrice: cost, barcode: "REF-" + n });
  });
  const snapshot = () => page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); return JSON.stringify((await db.products.toArray()).map((p) => ({ ...p, image: p.image && p.image.length }))); });
  const before = await snapshot();
  await page.goto(BASE + "/product-report"); await page.waitForSelector("[data-testid=pr-preview] .kt-page", { timeout: 40000 });
  const names = () => page.$$eval("[data-testid=pr-preview] .kt-card .kt-name", (e) => e.map((x) => x.textContent));
  const set = async (id, v) => { await page.getByTestId(id).selectOption(v); await page.waitForTimeout(250); };
  // 1 all
  let n = await names(); ok(n.length === 8 && new Set(n).size === 8, `all products: ${n.length} cards, no duplicates`);
  ok((await page.getByTestId("pr-pages").textContent()).length > 0 && (await page.locator("[data-testid=pr-preview] .kt-head h2").count()) === 4, "one heading per category (4 incl. uncategorised)");
  // 2 categories
  await set("pr-mode", "categories"); await page.getByTestId("pr-cat-0").check(); await page.waitForTimeout(250);
  const catNames = await page.$$eval("[data-testid=pr-cats] label span:first-of-type", (e) => e.map((x) => x.textContent));
  n = await names(); ok(n.length > 0 && n.length < 8, `selected category only (${catNames[0]}): ${n.join(",")}`);
  await page.getByTestId("pr-cat-1").check(); await page.waitForTimeout(250); const n2 = (await names()).length; ok(n2 > n.length, "second category adds its products (" + n2 + ")");
  // 3 mixed: add products already in the ticked categories + one outside -> no duplicates
  await set("pr-mode", "mixed");
  const allIds = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.toArray()).map((p) => [p.id, p.name, p.category]));
  const inCat = allIds.find((r) => r[2] === catNames[0]); const outCat = allIds.find((r) => r[2] === "Pains");
  await page.getByTestId(`pr-prod-${inCat[0]}`).check(); await page.getByTestId(`pr-prod-${outCat[0]}`).check(); await page.waitForTimeout(300);
  n = await names(); ok(n.length === n2 + 1 && new Set(n).size === n.length && n.includes(outCat[1]), `mixed selection: category + individual product, no duplicates (${n.length})`);
  await set("pr-mode", "products"); n = await names(); ok(n.length === 2 && n.includes(inCat[1]) && n.includes(outCat[1]), "individual products only: " + n.join(","));
  await set("pr-mode", "all");
  // 4 price range
  await page.getByTestId("pr-min").fill("10"); await page.getByTestId("pr-max").fill("30"); await page.waitForTimeout(300);
  n = await names(); ok(JSON.stringify(n.sort()) === JSON.stringify(["F2", "N1", "S1", "S2"].sort()) || JSON.stringify(n.sort()) === JSON.stringify(["F2", "S1", "S2", "N1"].sort()), "selling-price range 10-30: " + n.join(","));
  await set("pr-basis", "purchase"); n = await names(); ok(JSON.stringify(n.sort()) === JSON.stringify(["F2", "S1", "S2"].sort()), "purchase-price range 10-30 uses purchase prices: " + n.join(","));
  await page.getByTestId("pr-min").fill(""); await page.getByTestId("pr-max").fill(""); await set("pr-basis", "sale");
  // 5 stock
  await set("pr-stock", "out"); n = await names(); ok(JSON.stringify(n.sort()) === JSON.stringify(["F2", "S3"]), "out of stock: " + n.join(","));
  await set("pr-stock", "low"); n = await names(); ok(JSON.stringify(n.sort()) === JSON.stringify(["P2", "S2"]), "low stock (threshold 5): " + n.join(","));
  await set("pr-stock", "in"); n = await names(); ok(n.length === 6, "in stock: " + n.length);
  await set("pr-stock", "all");
  // 6 display
  const txt = () => page.$eval("[data-testid=pr-preview]", (e) => e.textContent);
  ok((await page.locator("[data-testid=pr-preview] .kt-price b").count()) === 8, "selling price shown by default");
  await set("pr-prices", "none"); ok((await page.locator("[data-testid=pr-preview] .kt-price").count()) === 0 && !/Achat/.test(await txt()), "no prices: neither selling nor purchase printed");
  await set("pr-prices", "purchase"); let t = await txt(); ok((await page.locator("[data-testid=pr-preview] .kt-price").count()) === 0 && /Achat/.test(t) && (await page.getByTestId("pr-cost-warn").count()) === 1, "purchase only: purchase printed, selling not, confidentiality warning shown");
  await set("pr-prices", "both"); t = await txt(); ok((await page.locator("[data-testid=pr-preview] .kt-price b").count()) === 8 && /Achat/.test(t), "both prices printed");
  await set("pr-prices", "sale");
  await page.getByTestId("pr-show-qty").check(); await page.getByTestId("pr-show-sku").check(); await page.getByTestId("pr-show-cat").check(); await page.waitForTimeout(300);
  t = await txt(); ok((await page.locator("[data-testid=pr-preview] .kt-qty").count()) === 8 && /REF-S1/.test(t) && /Catégorie/.test(t), "quantity chip (like the in-app card), SKU and category lines appear");
  await page.getByTestId("pr-show-image").uncheck(); await page.getByTestId("pr-show-unit").uncheck(); await page.waitForTimeout(300);
  ok((await page.locator("[data-testid=pr-preview] .kt-img").count()) === 0, "photo can be hidden");
  await page.getByTestId("pr-show-image").check(); await page.getByTestId("pr-show-name").uncheck(); await page.waitForTimeout(300);
  ok((await page.locator("[data-testid=pr-preview] .kt-name").count()) === 0, "name can be hidden");
  await page.getByTestId("pr-show-name").check(); await page.getByTestId("pr-show-qty").uncheck(); await page.getByTestId("pr-show-sku").uncheck(); await page.getByTestId("pr-show-cat").uncheck(); await page.getByTestId("pr-show-unit").check();
  await page.getByTestId("pr-group").uncheck(); await page.waitForTimeout(300);
  ok((await page.locator("[data-testid=pr-preview] .kt-head").count()) === 1, "flat list without category headings"); await page.getByTestId("pr-group").check();
  // 7 paper
  const dim = () => page.$eval("[data-testid=pr-preview] [data-page]", (e) => { const r = e.getBoundingClientRect(); return r.width / r.height; });
  const r0 = await dim(); ok(Math.abs(r0 - 210 / 297) < 0.01, "A4 portrait ratio");
  await set("pr-format", "a3"); await set("pr-orient", "landscape"); ok(Math.abs((await dim()) - 420 / 297) < 0.01, "A3 landscape ratio");
  await set("pr-format", "letter"); ok(Math.abs((await dim()) - 279.4 / 215.9) < 0.01, "Letter landscape ratio");
  await set("pr-format", "a4"); await set("pr-orient", "portrait"); await set("pr-cols", "4"); await page.getByTestId("pr-group").uncheck(); await page.waitForTimeout(300); ok((await page.$eval("[data-testid=pr-preview] .kt-row", (e) => e.children.length)) === 4, "4 columns -> 4 cards per row"); await page.getByTestId("pr-group").check();
  await set("pr-cols", "3");
  // 8 fidelity vs catalogue page
  const look = (sel) => page.evaluate((sel) => { const c = document.querySelector(sel + " .kt-card"); const cs = getComputedStyle(c); const nm = getComputedStyle(c.querySelector(".kt-name")); const im = c.querySelector(".kt-img").getBoundingClientRect(); const r = c.getBoundingClientRect(); const pg = c.closest("[data-page]").getBoundingClientRect(); return { bw: cs.borderTopWidth, bg: cs.backgroundColor, rad: cs.borderTopLeftRadius, nf: +(parseFloat(nm.fontSize) / c.offsetWidth).toFixed(4), cw: +(r.width / pg.width).toFixed(3), iw: +(im.width / r.width).toFixed(3), ih: +(im.height / im.width).toFixed(3), hd: document.querySelector(sel + " .kt-head") ? getComputedStyle(document.querySelector(sel + " .kt-head h2")).fontWeight : "" }; }, sel);
  const rep = await look("[data-testid=pr-preview]");
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 });
  const cov = page.getByTestId("cat-cover"); if (await cov.count()) await cov.uncheck().catch(() => {}); await page.waitForTimeout(500);
  const cat = await look("[data-testid=cat-preview]");
  ok(JSON.stringify({ ...rep }) === JSON.stringify({ ...cat }), "product-report card == catalogue card (border, bg, radius, font, size, image tile) " + JSON.stringify(rep) + " vs " + JSON.stringify(cat));
  // 9 saved configurations + presets
  await page.goto(BASE + "/product-report"); await page.waitForSelector("[data-testid=pr-preview] .kt-page", { timeout: 40000 });
  await page.getByTestId("pr-saved").selectOption("preset:stock"); await page.waitForTimeout(300);
  t = await txt(); ok(!/\bDH\b/.test(t) && (await page.locator("[data-testid=pr-preview] .kt-qty").count()) > 0, "preset 'Stock list': no prices, quantity shown");
  await page.getByTestId("pr-saved").selectOption("preset:internal"); await page.waitForTimeout(300);
  t = await txt(); ok(/Achat/.test(t) && /REF-S1/.test(t) && /Catégorie/.test(t), "preset 'Internal list': both prices + qty + SKU + category");
  await page.getByTestId("pr-saved").selectOption("preset:customer"); await page.waitForTimeout(300);
  ok(!/Achat/.test(await txt()) && (await page.locator("[data-testid=pr-preview] .kt-cover").count()) === 1, "preset 'Customer price catalogue': no purchase price, cover page");
  await page.getByTestId("pr-saved").selectOption("preset:category"); await page.waitForTimeout(300);
  ok((await page.getByTestId("pr-mode").inputValue()) === "categories", "preset 'Selected-category' switches selection mode");
  await set("pr-mode", "all"); await set("pr-prices", "none"); await set("pr-stock", "in"); await page.getByTestId("pr-name").fill("Ma liste"); await page.getByTestId("pr-save").click(); await page.waitForTimeout(600);
  await page.reload(); await page.waitForSelector("[data-testid=pr-preview], [data-testid=pr-empty]", { timeout: 40000 }); await page.waitForTimeout(600);
  const opts = await page.$$eval("[data-testid=pr-saved] option", (e) => e.map((x) => x.textContent));
  ok(opts.includes("Ma liste"), "saved configuration persists after reload");
  const sid = await page.$$eval("[data-testid=pr-saved] option", (e) => e.find((x) => x.textContent === "Ma liste").value);
  await page.getByTestId("pr-saved").selectOption(sid); await page.waitForTimeout(400);
  ok((await page.getByTestId("pr-prices").inputValue()) === "none" && (await page.getByTestId("pr-stock").inputValue()) === "in", "loading a saved configuration restores its filters and options");
  // 10 PDF == preview
  await set("pr-prices", "both"); await set("pr-stock", "all"); await page.getByTestId("pr-cover").check(); await page.waitForTimeout(400);
  const np = await page.locator("[data-testid=pr-preview] .kt-page").count();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("pr-pdf").click()]);
  await dl.saveAs("/tmp/product-report.pdf");
  const pdf = fs.readFileSync("/tmp/product-report.pdf").toString("latin1"); const npdf = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(npdf === np && npdf >= 2, `PDF pages (${npdf}) == preview pages (${np}), cover included`);
  // 11 delete saved
  await page.getByTestId("pr-saved").selectOption(sid); await page.getByTestId("pr-delete").click(); await page.waitForTimeout(500);
  ok(!(await page.$$eval("[data-testid=pr-saved] option", (e) => e.map((x) => x.textContent))).includes("Ma liste"), "saved configuration can be deleted");
  // 12 untouched data
  ok((await snapshot()) === before, "product data untouched by the report");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
