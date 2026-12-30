// Cover page: single language, no date/count line, centred whole logo, overlapping whole photos; quantity chip default; no product-number chip.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1300, height: 1500 } })).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    const mk = (a, c, w, h) => { const k = document.createElement("canvas"); k.width = w; k.height = h; const x = k.getContext("2d"); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, a); g.addColorStop(1, c); x.fillStyle = g; x.fillRect(0, 0, w, h); return k.toDataURL("image/jpeg", 0.85); };
    await db.settings.add({ companyName: "DELIVFOOD", phone: "+212600000000", email: "a@b.ma", address: "Casablanca", logo: mk("#c00", "#fa0", 900, 260), currency: "DH", language: "ar", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "ar"); const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 }); sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const dims = [[300, 200], [200, 300], [260, 260], [400, 180], [180, 400], [300, 300], [320, 220], [220, 320]];
    for (let i = 0; i < 10; i++) { const [w, h] = dims[i % 8]; await db.products.add({ name: "منتج " + (i + 1), category: "فئة " + (1 + i % 3), stock: 10 + i, unit: "علبة", image: mk("#2a6", "#eee", w, h), createdAt: i, marginNormal: 3, lastPurchasePrice: 7 + i }); }
  });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 });
  const c = page.getByTestId("cat-cover"); if (!(await c.isChecked())) await c.check(); await page.waitForTimeout(500);
  const cover = page.locator("[data-testid=cat-preview] .kt-cover").first();
  const info = async () => cover.evaluate((el) => {
    const pr = el.getBoundingClientRect(); const rel = (r) => ({ l: (r.left - pr.left) / pr.width, r: (r.right - pr.left) / pr.width, t: (r.top - pr.top) / pr.height, b: (r.bottom - pr.top) / pr.height });
    const lg = el.querySelector(".logo img"); const lr = lg.getBoundingClientRect();
    return { text: el.innerText, logo: rel(lr), logoAspect: lr.width / lr.height, natAspect: lg.naturalWidth / lg.naturalHeight, cards: [...el.querySelectorAll(".col .ph")].map((d) => { const r = rel(d.getBoundingClientRect()); const im = d.querySelector("img"); return { ...r, fit: getComputedStyle(im).objectFit }; }), meta: !!el.querySelector(".meta") && getComputedStyle(el.querySelector(".meta")).display !== "none" };
  });
  const t = { ar: "كتالوج", fr: "Catalogue", en: "catalogue" };
  for (const [lang, label] of [["ar", "العربية"], ["fr", "Français"], ["en", "English"]]) {
    await page.getByRole("button", { name: label, exact: true }).click(); await page.waitForTimeout(500);
    const i = await info();
    ok(new RegExp(t[lang], "i").test(i.text), `${lang}: cover title is in the document language`);
    ok(!/·/.test(i.text) && !i.meta && !/\b\d+\s*(produits|products|منتج|catégories|categories|صنف)/i.test(i.text), `${lang}: no date / product count / category count line on the cover`);
    if (lang === "ar") ok(!/[A-Za-zÀ-ÿ]{4,}/.test(i.text.replace(/DELIVFOOD|Casablanca|a@b\.ma/g, "")), "ar: no French/English words on the cover (only company name and contacts)");
    if (lang === "fr") ok(!/[\u0600-\u06FF]/.test(i.text), "fr: no Arabic words on the cover");
  }
  await page.getByRole("button", { name: "العربية", exact: true }).click(); await page.waitForTimeout(500);
  const i = await info();
  ok(Math.abs((i.logo.l + i.logo.r) / 2 - 0.5) < 0.02, `logo horizontally centred (${((i.logo.l + i.logo.r) / 2).toFixed(3)})`);
  ok(i.logo.l > 0.05 && i.logo.r < 0.95 && i.logo.t > 0.03, "logo fully inside the page with margins (not cropped at an edge)");
  ok(Math.abs(i.logoAspect / i.natAspect - 1) < 0.02, `logo keeps its own proportions (${i.logoAspect.toFixed(2)} vs ${i.natAspect.toFixed(2)})`);
  ok(i.cards.length === 8 && i.cards.every((k) => k.l >= 0 && k.r <= 1 && k.t > 0.45 && k.b < 0.93), "8 photo cards, every one fully inside the page");
  ok(i.cards.every((k) => k.fit === "contain"), "photos are shown whole (object-fit: contain), never cropped");
  const overlap = i.cards.some((a, x) => i.cards.some((b2, y) => y > x && a.l < b2.r && b2.l < a.r && a.t < b2.b && b2.t < a.b));
  ok(overlap, "photo cards overlap each other (layered composition)");
  // product pages
  const pageTxt = await page.locator("[data-testid=cat-preview] .kt-page").nth(1).innerText();
  ok(!/catalogue produits|product catalogue/i.test(pageTxt), "Arabic pages carry no French/English header");
  ok((await page.locator("[data-testid=cat-preview] .kt-qty").count()) > 0, "quantity chip is on by default (like the in-app card)");
  ok((await page.locator("[data-testid=cat-preview] .kt-id").count()) === 0 && (await page.getByTestId("cat-show-id").count()) === 0, "no product-number chip and no option for it");
  // no logo -> company name centred
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const s = (await db.settings.toArray())[0]; await db.settings.update(s.id, { logo: "" }); }); await page.waitForTimeout(800);
  const w = await cover.evaluate((el) => { const w = el.querySelector(".wm"); return w ? { txt: w.textContent, c: getComputedStyle(w).justifyContent } : null; });
  ok(w && w.txt === "DELIVFOOD" && w.c === "center", "without a logo the company name is centred in the logo area");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
