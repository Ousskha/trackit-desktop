// Whole-app language audit: every route (+ report dialogs) in ar/fr/en must show no text of another language. BASE=... [LANGS=ar,fr,en] node e2e/app-l10n.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199"; const LANGS = (process.env.LANGS || "ar,fr,en").split(",");
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const ROUTES = ["/", "/sales", "/purchases", "/history?tab=sales", "/history?tab=purchases", "/catalog", "/products", "/stock", "/customers", "/suppliers", "/debts", "/expenses", "/profits", "/activity", "/catalogue-pdf", "/categories"];
// words that legitimately stay Latin in every language (brand, units, standards, shortcuts)
const ALLOW = /^(Trackit|TRACKIT|DH|MAD|PDF|A4|A3|WhatsApp|Ctrl|UNLICENSED|TEST|BUILD|LICENSE|CHECK|DISABLED|NOT|FOR|CUSTOMERS|Admin|admin|kg|ml|cl|Letter|Excel|CSV|ICE|SKU|OK|Tauri|ID|IBAN|RIB|TVA|QR|JSON|IndexedDB|alt|Français|English|العربية|Dec|Fri|AM|PM|[A-Z]\d*)$/;
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  for (const lang of LANGS) {
    const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "vite-error-overlay{display:none!important}"; document.head.appendChild(s); }); });
    await page.goto(BASE + "/auth");
    await page.evaluate(async (lang) => {
      const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
      await db.settings.add({ companyName: "شركة الأطلس", currency: lang === "ar" ? "د.م." : "DH", language: lang, saleSeq: 1, purchaseSeq: 1, paymentSeq: 1, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4", phone: "0522000000" });
      const uid = await db.users.add({ name: "مدير", role: "admin", active: true, createdAt: Date.now() });
      sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid)); localStorage.setItem("app_lang", lang);
      const now = Date.now(); await db.categories.add({ name: "مواد", createdAt: 1 });
      const A = await db.products.add({ name: "زيت", category: "مواد", unit: "لتر", stock: 3, createdAt: 1, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 7, lastPurchasePrice: 7, minStock: 5 });
      const c = await db.customers.add({ name: "زبون أول", createdAt: 1 }); const s = await db.suppliers.add({ name: "مورد أول", createdAt: 1 });
      const sale = await db.sales.add({ customerId: c, customerName: "زبون أول", date: now, items: [{ productId: A, productName: "زيت", quantity: 3, unitPurchasePrice: 7, priceType: "normal", priceBasis: "last", margin: 3, unitSellPrice: 10, lineTotal: 30 }], total: 30, paid: 10, profit: 9, remaining: 20, invoiceNumber: "F-1", paymentMethod: "cash" });
      await db.purchases.add({ productId: A, supplierId: s, quantity: 10, unitPrice: 7, total: 70, paid: 30, remaining: 40, date: now, groupId: 5, invoiceNumber: "A-1", paymentMethod: "cheque" });
      await db.expenses.add({ description: "كراء", amount: 100, date: now, category: "أخرى", paymentMethod: "cash", createdAt: now });
      await db.movements.add({ productId: A, productName: "زيت", type: "sale", quantity: 3, stockBefore: 6, stockAfter: 3, date: now, reference: "F-1" });
    }, lang);
    const leaks = async (route) => page.evaluate(({ lang, ALLOW }) => {
      const allow = new RegExp(ALLOW); const out = new Set();
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const bad = (txt) => {
        if (lang === "ar") return (txt.match(/[A-Za-zÀ-ÿ]{2,}/g) || []).filter((x) => !allow.test(x));
        return (txt.match(/[\u0600-\u06FF]{2,}/g) || []).filter((x) => !/^(العربية|شركة|الأطلس|مدير|زيت|زبون|مورد|أول|مواد|لتر|كراء|أخرى)$/.test(x));
      };
      while (w.nextNode()) { const n = w.currentNode; const el = n.parentElement; if (!el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue; const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden") continue; if (el.closest("[data-keep-lang]")) continue; const r = el.getBoundingClientRect(); if (r.width === 0 && r.height === 0) continue; const t = n.textContent.replace(/\b[A-Z]{1,3}-\d+\b/g, " "); bad(t).forEach((x) => out.add(x + " ⟵ " + t.trim().slice(0, 50))); }
      for (const el of document.querySelectorAll("[placeholder],[title],[aria-label]")) for (const a of ["placeholder", "title", "aria-label"]) { const v = el.getAttribute(a); if (v) bad(v.replace(/\b[A-Z]{1,3}-\d+\b/g, " ")).forEach((x) => out.add("@" + a + " " + x + " ⟵ " + v.slice(0, 50))); }
      return [...out];
    }, { lang, ALLOW: ALLOW.source });
    for (const r of ROUTES) {
      await page.goto(BASE + r); await page.waitForTimeout(1300);
      const l = await leaks(r); ok(l.length === 0, `[${lang}] ${r}${l.length ? " — " + l.slice(0, 8).join(" | ") : ""}`);
    }
    // report dialogs / page report buttons
    for (const r of ["/sales", "/purchases", "/stock", "/debts", "/expenses", "/profits", "/customers", "/suppliers", "/history?tab=sales"]) {
      await page.goto(BASE + r); await page.waitForTimeout(1000);
      const btn = page.locator('[data-testid^="page-report-"]').first();
      if (await btn.count()) { await btn.click().catch(() => {}); await page.waitForTimeout(900); const l = await leaks(r + " report dialog"); ok(l.length === 0, `[${lang}] ${r} → report dialog${l.length ? " — " + l.slice(0, 8).join(" | ") : ""}`); await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
    }
    ok(errs.length === 0, `[${lang}] no page errors ${errs.slice(0, 2)}`);
  }
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
