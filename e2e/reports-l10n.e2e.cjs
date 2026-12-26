// Localization audit: every report (HTML payload that feeds preview/print/PDF) must contain NO text from another language's UI labels. BASE=... node e2e/reports-l10n.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  // Seed with ARABIC-ONLY user data so that any Latin letter in an Arabic report is a leaked UI label.
  const kinds = ["sales", "purchases", "expenses", "debts", "profit", "parties", "statement", "performance", "cash", "movements", "stockperf", "returns"];
  const res = await page.evaluate(async (kinds) => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "شركة الأطلس", currency: "د.م.", language: "ar", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4", phone: "0522000000", address: "الدار البيضاء" });
    const uid = await db.users.add({ name: "مدير", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const now = Date.now();
    const A = await db.products.add({ name: "زيت", category: "مواد", unit: "لتر", stock: 40, createdAt: 1, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 7, lastPurchasePrice: 7 });
    const c = await db.customers.add({ name: "زبون أول", createdAt: 1 }); const s = await db.suppliers.add({ name: "مورد أول", createdAt: 1 });
    const sale = await db.sales.add({ customerId: c, customerName: "زبون أول", date: now, items: [{ productId: A, productName: "زيت", quantity: 3, unitPurchasePrice: 7, priceType: "normal", priceBasis: "last", margin: 3, unitSellPrice: 10, lineTotal: 30 }], total: 30, paid: 10, profit: 9, remaining: 20, invoiceNumber: "F-1", paymentMethod: "cash" });
    await db.sales.add({ date: now, customerName: "", items: [{ productId: A, productName: "زيت", quantity: 1, unitPurchasePrice: 7, priceType: "normal", priceBasis: "last", margin: 3, unitSellPrice: 10, lineTotal: 10 }], total: 10, paid: 10, profit: 3, remaining: 0, invoiceNumber: "F-2", paymentMethod: "transfer" });
    const pu = await db.purchases.add({ productId: A, supplierId: s, quantity: 10, unitPrice: 7, total: 70, paid: 30, remaining: 40, date: now, groupId: 5, invoiceNumber: "A-1", paymentMethod: "cheque" });
    await db.payments.add({ type: "customer", refType: "sale", refId: sale, amount: 5, date: now, invoiceNumber: "R-000001", refInvoiceNumber: "F-1", partyName: "زبون أول", paymentMethod: "cash" });
    await db.payments.add({ type: "supplier", refType: "purchase", refId: pu, amount: 5, date: now, invoiceNumber: "R-000002", refInvoiceNumber: "A-1", partyName: "مورد أول", paymentMethod: "cash" });
    await db.expenses.add({ description: "كراء", amount: 100, date: now, category: "أخرى", paymentMethod: "cash", createdAt: now });
    for (const [t, q, bef, aft] of [["sale", 3, 43, 40], ["purchase", 10, 30, 40], ["customer_return", 1, 40, 41], ["damaged", 1, 41, 40], ["adjustment", 1, 40, 41], ["supplier_return", 1, 41, 40]]) await db.movements.add({ productId: A, productName: "زيت", type: t, quantity: q, stockBefore: bef, stockAfter: aft, date: now, reference: "F-1" });
    await db.stockDocs.add({ number: "SD-000001", kind: "customer_return", date: now, createdAt: now, items: [{ productId: A, productName: "زيت", quantity: 1, unitValue: 10, lineTotal: 10, stockBefore: 40, stockAfter: 41, condition: "resalable" }], total: 10, refType: "sale", refId: sale, refNumber: "F-1", partyType: "customer", partyId: c, partyName: "زبون أول" });
    return { c, s };
  }, kinds);
  await page.goto(BASE + "/"); await page.waitForTimeout(1500);
  const collect = (lang) => page.evaluate(async ({ kinds, ids, lang }) => {
    const { db } = await import("/src/lib/db.ts"); const ip = await import("/src/lib/invoice-preview.ts"); const rep = await import("/src/lib/reports.ts"); const rf = await import("/src/lib/reports-filtered.ts");
    const s = (await db.settings.toArray())[0]; const out = {}; let cur = null; const off = ip.onInvoicePreview((p) => { out[cur] = p; });
    const run = async (name, fn) => { cur = name; await fn(); await new Promise((r) => setTimeout(r, 30)); };
    await run("stock", () => rep.showStockReport(s, lang)); await run("period", () => rep.showPeriodReport(s, lang));
    for (const k of kinds) { const f = {}; if (k === "statement") { f.customerId = ids.c; } await run(k, () => rf.showFilteredReport(s, lang, k, f)); }
    await run("statement-supplier", () => rf.showFilteredReport(s, lang, "statement", { supplierId: ids.s }));
    off(); return Object.fromEntries(Object.entries(out).map(([k, p]) => [k, { title: p.title, filename: p.filename, dir: p.dir, lang: p.lang, html: p.html }]));
  }, { kinds, ids: res, lang });
  const strip = (h) => h.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
  const LATIN_ID = /\b[A-Z]{1,3}-\d+\b/g; // document numbers like F-1, R-000001, SD-000001
  for (const lang of ["ar", "fr", "en"]) {
    const out = await collect(lang); const names = Object.keys(out);
    ok(names.length >= 14, `[${lang}] ${names.length} reports generated`);
    if (process.env.SHOW) for (const n of names) console.log("   file:", lang, n, out[n].filename, "|", out[n].title);
    for (const n of names) {
      const p = out[n]; const text = strip(p.html + " " + p.title).replace(LATIN_ID, " ");
      if (lang === "ar") {
        const latin = (text.match(/[A-Za-z]{2,}/g) || []).filter((w) => !/^(DH|MAD)$/.test(w));
        ok(latin.length === 0, `[ar] report "${n}" has no Latin UI text${latin.length ? " — LEAKS: " + [...new Set(latin)].slice(0, 12).join(", ") : ""}`);
        ok(p.dir === "rtl" && p.lang === "ar", `[ar] report "${n}" is RTL/ar`);
      } else {
        const arab = (text.match(/[\u0600-\u06FF]{2,}/g) || []).filter((w) => !/^(زيت|زبون|مورد|أول|شركة|الأطلس|مدير|كراء|مواد|لتر|الدار|البيضاء)$/.test(w));
        ok(arab.length === 0, `[${lang}] report "${n}" has no Arabic UI text${arab.length ? " — LEAKS: " + [...new Set(arab)].slice(0, 12).join(", ") : ""}`);
        if (lang === "fr" || lang === "en") {
          // the other Latin language must not leak either (French words in English reports and vice-versa)
          const frWords = /\b(Rapport|Ventes|Achats|Dépenses|Bénéfice|Facture|Client|Fournisseur|Paiement|Montant|Reste|Payé)\b/;
          const enWords = /\b(Report|Sales|Purchases|Expenses|Profit|Invoice|Customer|Supplier|Payment|Amount|Remaining|Paid)\b/;
          if (lang === "en") ok(!frWords.test(text), `[en] report "${n}" has no French labels`);
          if (lang === "fr") { const m = text.match(enWords); ok(!m, `[fr] report "${n}" has no English labels${m ? " — " + m[0] : ""}`); }
        }
      }
    }
  }
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2)); console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
