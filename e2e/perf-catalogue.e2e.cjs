// Measured performance with hundreds / thousands of products (prints real timings). BASE=... node e2e/perf-catalogue.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const SIZES = (process.env.PERF_SIZES || "500,2000,5000").split(",").map(Number);
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth");
  const rows = [];
  for (const N of SIZES) {
    const seed = await page.evaluate(async (N) => {
      const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
      const imgs = [0, 1, 2, 3, 4].map((k) => { const c = document.createElement("canvas"); c.width = 220; c.height = 220; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 220, 220); g.addColorStop(0, `hsl(${k * 60},70%,55%)`); g.addColorStop(1, `hsl(${k * 60 + 40},80%,70%)`); x.fillStyle = g; x.fillRect(0, 0, 220, 220); for (let i = 0; i < 40; i++) { x.fillStyle = `hsla(${i * 9},60%,50%,.5)`; x.fillRect((i * 37) % 200, (i * 53) % 200, 20, 20); } return c.toDataURL("image/jpeg", .7); });
      await db.settings.add({ companyName: "Perf Co", phone: "+212600000000", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
      localStorage.setItem("app_lang", "fr");
      const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
      sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
      const t0 = performance.now(); const rows = [];
      for (let i = 0; i < N; i++) rows.push({ name: `Produit ${i + 1}`, category: `Categorie ${(i % 25) + 1}`, stock: i % 40, unit: "pcs", image: imgs[i % 5], createdAt: i, marginNormal: 3, lastPurchasePrice: 5 + (i % 50), barcode: `SKU${i}` });
      await db.products.bulkAdd(rows);
      return { ms: Math.round(performance.now() - t0), imgKB: Math.round(imgs[0].length / 1024) };
    }, N);
    // pure layout cost
    const pure = await page.evaluate(async (N) => {
      const m = await import("/src/lib/catalogue/model.ts"); const { db } = await import("/src/lib/db.ts");
      const prods = await db.products.toArray(); const t0 = performance.now();
      const secs = m.layoutSections(prods, {}, {}); const t1 = performance.now();
      const pages = m.paginate(secs, m.geometry({ cols: 3, show: {} }), []); const t2 = performance.now();
      return { sections: secs.length, pages: pages.length, layoutMs: Math.round(t1 - t0), paginateMs: Math.round(t2 - t1) };
    }, N);
    // UI: time until the preview has its first page + all pages rendered
    const t0 = Date.now();
    await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 120000 });
    const firstMs = Date.now() - t0;
    const nPages = await page.locator("[data-testid=cat-preview] .kt-page").count();
    const cards = await page.locator("[data-testid=cat-preview] .kt-card").count();
    // interaction latency: toggle a display option and wait for the DOM to change
    const li = Date.now(); await page.getByTestId("cat-show-qty").check(); await page.waitForFunction(() => /Stock/.test(document.querySelector("[data-testid=cat-preview]")?.textContent || ""), null, { timeout: 120000 }); const toggleMs = Date.now() - li;
    // product report over the same data
    const tr = Date.now(); await page.goto(BASE + "/product-report"); await page.waitForSelector("[data-testid=pr-preview] .kt-page", { timeout: 120000 }); const reportMs = Date.now() - tr;
    // PDF (rasterised): measure for the first run only up to 2000 to keep CI bounded
    let pdfMs = null, pdfPages = null, pdfMB = null;
    if (N <= Number(process.env.PERF_PDF_MAX || 2000)) {
      await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 120000 });
      const tp = Date.now(); const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 540000 }), page.getByTestId("cat-pdf").click()]);
      await dl.saveAs("/tmp/perf.pdf"); pdfMs = Date.now() - tp; const buf = require("fs").readFileSync("/tmp/perf.pdf"); pdfMB = +(buf.length / 1048576).toFixed(1); pdfPages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
    }
    // backup export + restore time
    const bk = await page.evaluate(async () => { const m = await import("/src/lib/backup.ts"); const t0 = performance.now(); const blob = await m.exportBackup(); const text = await blob.text(); return { exportMs: Math.round(performance.now() - t0), mb: +(text.length / 1048576).toFixed(1) }; });
    const r = { products: N, seedMs: seed.ms, ...pure, firstPreviewMs: firstMs, previewPages: nPages, previewCards: cards, toggleMs, productReportMs: reportMs, pdfMs, pdfPages, pdfMB, backupExportMs: bk.exportMs, backupMB: bk.mb };
    rows.push(r); console.log("PERF " + JSON.stringify(r));
    ok(cards === N && pure.pages >= Math.ceil(N / 12), `${N} products: every product is in the preview (${cards} cards, ${nPages} pages)`);
    if (pdfPages !== null) ok(pdfPages === nPages, `${N} products: PDF pages (${pdfPages}) == preview pages (${nPages})`);
  }
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  require("fs").writeFileSync("/tmp/perf-results.json", JSON.stringify(rows, null, 1));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
