/**
 * Catalogue PDF — browser E2E (Playwright + Chromium against `vite dev`).
 * Usage: BASE=http://localhost:5199 OUT=/some/dir node e2e/catalogue.e2e.cjs
 * Seeds a throw-away IndexedDB, so it never touches real data.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const { execSync } = require("child_process");
const BASE = process.env.BASE || "http://localhost:5199";
const OUT = process.env.OUT || "/tmp/catalogue-e2e";
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };

const SEED = async ({ lang }) => {
  const { db } = await import("/src/lib/db.ts");
  await db.delete(); await db.open();
  const img = (hue, shape) => {
    const c = document.createElement("canvas"); c.width = c.height = 400;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 400, 400);
    x.fillStyle = `hsl(${hue} 60% 55%)`;
    if (shape) { x.beginPath(); x.arc(200, 200, 140, 0, 7); x.fill(); } else { x.fillRect(90, 60, 220, 280); }
    x.fillStyle = "rgba(255,255,255,.5)"; x.fillRect(140, 100, 40, 200);
    return c.toDataURL("image/jpeg", 0.85);
  };
  const cats = lang === "ar"
    ? ["المواد الاستهلاكية", "مواد التغليف", "مشروبات", "أدوات", "نظافة"]
    : ["Consommables", "Emballage", "Boissons", "Accessoires", "Hygiène"];
  for (const n of cats) await db.categories.add({ name: n, createdAt: Date.now() });
  const names = lang === "ar"
    ? ["صلصة طماطم", "جبن شدر", "علبة بيتزا", "كيس ورقي", "عصير برتقال", "ماء معدني", "مكنسة", "صابون سائل"]
    : ["Sauce tomate", "Fromage cheddar", "Boîte pizza", "Sac papier", "Jus d’orange", "Eau minérale", "Balai", "Savon liquide"];
  let id = 0;
  const add = async (name, category, i, withImg = true, extra = {}) => {
    id++;
    await db.products.add({
      name, category, unit: i % 3 === 0 ? (lang === "ar" ? "كرتون" : "Carton") : "", stock: 4321 + i,
      createdAt: Date.now() + id, marginNormal: 3.33, marginWholesale: 2, marginSpecial: 1,
      firstPurchasePrice: 7.77, lastPurchasePrice: 7.77, image: withImg ? img((i * 37) % 360, i % 2) : undefined, ...extra,
    });
  };
  // 8 products per category (3 pages worth) + oddities
  for (let c = 0; c < cats.length; c++) for (let k = 0; k < 8 + c; k++) await add(`${names[(c + k) % names.length]} ${c}-${k}`, cats[c], k + c, k % 4 !== 3);
  await add(lang === "ar" ? "منتج باسم طويل جدا جدا يتجاوز سطرين بالتأكيد لاختبار القص والتنسيق في البطاقة الواحدة" : "Produit avec un nom extrêmement long qui dépasse largement deux lignes pour tester la troncature dans la carte", cats[3], 1);
  await add("No category item", "", 2);
  await add("Unpriced item", cats[2], 3, true, { firstPurchasePrice: 0, lastPurchasePrice: 0, marginNormal: 0 });
  await db.settings.clear();
  await db.settings.add({ companyName: lang === "ar" ? "شركة الأطلس للتوزيع" : "Atlas Distribution", currency: lang === "ar" ? "د.م." : "DH", language: lang, phone: "05 22 00 00 00", address: "Casablanca", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
  await db.users.clear();
  const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
  sessionStorage.setItem("app_session_user_id", String(uid));
  localStorage.setItem("app_remember_user_id", String(uid));
  return cats;
};

async function scenario(browser, lang, withLogo) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth"); await page.waitForLoadState("domcontentloaded");
  const cats = await page.evaluate(SEED, { lang });
  if (withLogo) await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts");
    const c = document.createElement("canvas"); c.width = c.height = 300; const x = c.getContext("2d");
    x.fillStyle = "#14532d"; x.beginPath(); x.arc(150, 150, 140, 0, 7); x.fill(); x.fillStyle = "#fff"; x.font = "bold 150px sans-serif"; x.textAlign = "center"; x.fillText("A", 150, 200);
    const s = (await db.settings.toArray())[0]; await db.settings.update(s.id, { logo: c.toDataURL("image/png") });
  });
  await page.goto(BASE + "/catalogue-pdf");
  await page.waitForSelector('[data-testid="cat-preview"]', { timeout: 30000 });
  await page.waitForTimeout(800);
  const T = `${lang}${withLogo ? "-logo" : ""}`;
  // choose catalogue language to match
  await page.getByRole("button", { name: lang === "ar" ? "العربية" : "Français" }).first().click();
  await page.waitForTimeout(500);

  const headings = () => page.$$eval(".kt-head h2", (e) => e.map((x) => x.textContent));
  const prio = lang === "ar" ? ["المواد الاستهلاكية", "مواد التغليف"] : ["Consommables", "Emballage"];
  let h = await headings();
  console.log(T, "all-order:", JSON.stringify(h));
  ok(h[0] === prio[0] && h[1] === prio[1], `[${T}] all categories: Consommables first, Emballage second`);
  ok(h.length === 6 && /autres|Other|أخرى/i.test(h[h.length - 1]), `[${T}] uncategorised group last (${h.length} sections)`);
  const nPages = await page.$$eval("[data-page]", (e) => e.length);
  ok(nPages >= 8, `[${T}] multi-page (${nPages} pages)`);
  await page.screenshot({ path: `${OUT}/${T}-preview-full.png`, fullPage: false });

  // geometry: every card inside its page body, no overlaps, nothing clipped
  const geo = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll(".kt-page").forEach((pg, i) => {
      const body = pg.querySelector(".kt-body"); if (!body) return;
      const b = body.getBoundingClientRect();
      const cards = [...pg.querySelectorAll(".kt-card")].map((c) => c.getBoundingClientRect());
      cards.forEach((r) => { if (r.bottom > b.bottom + 0.5 || r.top < b.top - 0.5 || r.left < b.left - 0.5 || r.right > b.right + 0.5) bad.push(`p${i} outside`); });
      for (let a = 0; a < cards.length; a++) for (let c = a + 1; c < cards.length; c++) {
        const A = cards[a], B = cards[c];
        if (A.left < B.right - 0.5 && B.left < A.right - 0.5 && A.top < B.bottom - 0.5 && B.top < A.bottom - 0.5) bad.push(`p${i} overlap`);
      }
      pg.querySelectorAll(".kt-name").forEach((n) => { if (n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).webkitLineClamp !== "2") bad.push("name unclamped"); });
      pg.querySelectorAll(".kt-price").forEach((n) => { if (n.scrollWidth > n.clientWidth + 1) bad.push(`p${i} price clipped`); });
      const heads = pg.querySelectorAll(".kt-body > *"); const last = heads[heads.length - 1];
      if (last && last.classList.contains("kt-head")) bad.push(`p${i} heading orphan`);
    });
    return bad;
  });
  ok(geo.length === 0, `[${T}] no overflow/overlap/orphan headings/clipped prices ${geo.slice(0, 3)}`);
  const imgFit = await page.$$eval(".kt-img img", (e) => e.every((i) => getComputedStyle(i).objectFit === "contain"));
  ok(imgFit, `[${T}] images use object-fit:contain (no stretching)`);
  ok((await page.$$eval(".kt-img.ph", (e) => e.length)) > 0, `[${T}] placeholder shown for products without image`);

  // confidentiality + price
  const txt = await page.$eval('[data-testid="cat-preview"]', (e) => e.innerText);
  ok(!/7[.,]77|3[.,]33|43\d\d/.test(txt), `[${T}] no purchase price / margin / stock number in catalogue`);
  ok(/11[.,]10/.test(txt), `[${T}] selling price 11.10 shown (7.77 + 3.33)`);
  ok(txt.includes(lang === "ar" ? "د.م." : "DH"), `[${T}] currency symbol follows language/settings`);
  ok(!/Unpriced item/.test(txt), `[${T}] unpriced product hidden by default`);
  if (withLogo) ok((await page.$$eval(".kt-cover .logo img", (e) => e.length)) === 1, `[${T}] cover uses the shop logo`);
  else ok((await page.$$eval(".kt-cover .wm", (e) => e[0]?.textContent)) === (lang === "ar" ? "شركة الأطلس للتوزيع" : "Atlas Distribution"), `[${T}] cover falls back to typographic company name`);
  const dir = await page.$eval(".kt-doc", (e) => getComputedStyle(e).direction);
  ok(dir === (lang === "ar" ? "rtl" : "ltr"), `[${T}] document direction ${dir}`);
  // include unpriced
  await page.getByLabel(/Inclure|إدراج/).check(); await page.waitForTimeout(300);
  ok(/Unpriced item/.test(await page.$eval('[data-testid="cat-preview"]', (e) => e.innerText)), `[${T}] unpriced shown when opted in`);
  await page.getByLabel(/Inclure|إدراج/).uncheck();

  // selected categories
  await page.getByRole("button", { name: lang === "ar" ? "أصناف محددة" : "Catégories choisies" }).click();
  await page.waitForTimeout(300);
  ok(await page.$eval('[data-testid="cat-empty"]', () => true).catch(() => false), `[${T}] selected mode with nothing picked → empty state, buttons disabled`);
  ok(await page.$eval('[data-testid="cat-pdf"]', (b) => b.disabled), `[${T}] generate disabled while empty`);
  for (const n of [cats[2], cats[1], cats[3]]) await page.locator('[data-testid="cat-chips"] button', { hasText: n }).first().click();
  await page.waitForTimeout(500);
  h = await headings();
  console.log(T, "picked-order:", JSON.stringify(h));
  ok(JSON.stringify(h) === JSON.stringify([cats[1], ...[cats[2], cats[3]].sort((a, b) => a.localeCompare(b, lang))]), `[${T}] selected categories keep priority order (Emballage → others alphabetical)`);
  await page.screenshot({ path: `${OUT}/${T}-preview-selected.png` });
  // pick Consommables too -> goes first
  await page.locator('[data-testid="cat-chips"] button', { hasText: cats[0] }).first().click(); await page.waitForTimeout(300);
  h = await headings();
  ok(h[0] === cats[0] && h[1] === cats[1], `[${T}] adding Consommables puts it first`);

  // back to all, generate PDF
  await page.getByRole("button", { name: lang === "ar" ? "كل الأصناف" : "Toutes les catégories" }).click(); await page.waitForTimeout(500);
  const expectPages = await page.$$eval("[data-page]", (e) => e.length);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 240000 }), page.click('[data-testid="cat-pdf"]')]);
  const pdf = `${OUT}/catalogue-${T}.pdf`; await dl.saveAs(pdf);
  const info = execSync(`pdfinfo "${pdf}"`).toString();
  const pn = +/Pages:\s+(\d+)/.exec(info)[1];
  ok(pn === expectPages, `[${T}] PDF pages (${pn}) == preview pages (${expectPages})`);
  ok(/210 x 297|595\.\d+ x 841/.test(info), `[${T}] PDF is A4`);
  console.log(T, "pdf size KB:", Math.round(fs.statSync(pdf).size / 1024));
  execSync(`pdftoppm -r 70 -png -f 1 -l 4 "${pdf}" "${OUT}/pdf-${T}"`);
  execSync(`pdftoppm -r 110 -png -f 2 -l 2 "${pdf}" "${OUT}/pdfhi-${T}"`);

  // print path: the same HTML laid out by Chromium's print engine
  const printHtml = await page.evaluate(async () => {
    const m = await import("/src/lib/catalogue/pdf.ts"); const r = await import("/src/lib/catalogue/render.ts");
    const dd = await import("/src/lib/doc-pdf.ts"); const mo = await import("/src/lib/catalogue/model.ts");
    const pages = [...document.querySelectorAll("[data-page] .kt-doc")].map((d) => d.innerHTML);
    return dd.buildDocDocument({ title: "p", html: r.wrapDoc(pages.join(""), document.querySelector(".kt-doc").lang), widthMm: 210, filename: "x", dir: document.querySelector(".kt-doc").dir, lang: document.querySelector(".kt-doc").lang, extraCss: r.catalogueCss(mo.geometry()) + " body{padding:0 !important} @page{size:A4;margin:0} html,body{width:210mm;height:auto}" });
  });
  const p2 = await ctx.newPage(); await p2.setContent(printHtml, { waitUntil: "load" }); await p2.waitForTimeout(800);
  const pp = `${OUT}/print-${T}.pdf`; await p2.pdf({ path: pp, preferCSSPageSize: true, printBackground: true });
  const pinfo = execSync(`pdfinfo "${pp}"`).toString();
  ok(+/Pages:\s+(\d+)/.exec(pinfo)[1] === expectPages, `[${T}] print layout (Chromium print engine) = ${expectPages} A4 pages, none blank/extra`);
  ok(errs.length === 0, `[${T}] no page errors ${errs.slice(0, 2)}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await scenario(browser, "fr", false);
  await scenario(browser, "ar", true);
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
