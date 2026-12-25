// Cart fully visible (nothing under the header, no page scroll) + category chips wrap (no horizontal scroll). ar/fr/en x sizes. BASE=... [SHOTS=dir] node e2e/cartfit.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199"; const SHOTS = process.env.SHOTS || "/tmp/cartfit";
require("fs").mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const SIZES = [[1920, 1080], [1366, 768], [1280, 720], [1024, 768], [800, 600], [390, 844]];
const CATS = ["Sauces", "Fromages", "Produits de boulangerie", "Barquettes aluminium", "Emballages plastiques", "Papiers d'emballage", "Sacs kraft", "Boissons gazeuses", "Jus naturels", "Produits laitiers", "Conserves", "Épicerie sèche", "Nettoyage", "Hygiène"];
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "vite-error-overlay{display:none!important}"; document.head.appendChild(s); }); });
  await page.goto(BASE + "/");
  for (const lang of ["en", "ar", "fr"]) {
    await page.evaluate(async ({ lang, CATS }) => {
      const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
      await db.settings.add({ companyName: "T", currency: "DH", language: lang, saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
      const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
      sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
      localStorage.setItem("app_lang", lang);
      for (const c of CATS) await db.categories.add({ name: c, createdAt: 1 });
      for (let i = 0; i < 28; i++) await db.products.add({ name: `Produit ${i + 1}`, category: CATS[i % CATS.length], unit: "Carton", stock: 100, createdAt: 1 + i, marginNormal: 5, marginWholesale: 3, marginSpecial: 1 });
    }, { lang, CATS });
    for (const route of ["/sales", "/purchases"]) for (const [w, h] of SIZES) {
      const tag = `[${lang} ${route} ${w}x${h}]`;
      await page.setViewportSize({ width: w, height: h }); await page.goto(BASE + route); await page.waitForTimeout(1300);
      for (let i = 1; i <= 6; i++) await page.getByText(`Produit ${i}`, { exact: true }).first().click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const aside = [...document.querySelectorAll("aside")].filter((a) => a.getBoundingClientRect().width > 150 && getComputedStyle(a).display !== "none").pop();
        const header = document.querySelector("main > div.sticky"); const hb = header ? header.getBoundingClientRect().bottom : 0;
        const r = aside.getBoundingClientRect(); const chips = document.querySelector("[data-testid=category-chips]");
        const kids = chips ? [...chips.children] : []; const rows = new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top))).size;
        const first = aside.firstElementChild.getBoundingClientRect(); const probe = document.elementFromPoint(first.left + first.width / 2, first.top + 8);
        return { docScroll: document.scrollingElement.scrollHeight - innerHeight, asideTop: Math.round(r.top), headerBottom: Math.round(hb), asideBottom: Math.round(r.bottom), vh: innerHeight, hscroll: document.scrollingElement.scrollWidth - innerWidth, chipsH: chips ? chips.scrollWidth - chips.clientWidth : 0, rows, nchips: kids.length, headCovered: !(aside.contains(probe)), firstTop: Math.round(first.top) };
      });
      ok(m.docScroll <= 1 && m.hscroll <= 1, `${tag} page does not scroll (docScroll ${m.docScroll}, hscroll ${m.hscroll})`);
      ok(m.asideTop >= m.headerBottom - 1 && m.asideBottom <= m.vh + 1 && !m.headCovered, `${tag} cart fully below header & inside viewport (top ${m.asideTop} / header ${m.headerBottom} / bottom ${m.asideBottom} / vh ${m.vh}, covered=${m.headCovered})`);
      ok(m.chipsH <= 0 && m.nchips >= 14 && (m.rows > 1 || w >= 1920), `${tag} category chips wrap: ${m.nchips} chips in ${m.rows} rows, no horizontal scroll`);
      if ((w === 1366 || w === 390 || w === 1024) ) await page.screenshot({ path: `${SHOTS}/${lang}${route.replace("/", "-")}-${w}x${h}.png` });
    }
  }
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2)); console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
