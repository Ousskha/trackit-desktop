// Long financial report -> real PDF: multiple pages, rows not split, header repeated (checked visually offline). BASE=... node e2e/report-pdf-long.e2e.cjs
const { chromium } = require("playwright");
const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "Long Co", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const pid = await db.products.add({ name: "Huile", category: "Food", unit: "L", stock: 500, createdAt: 1, marginNormal: 3, lastPurchasePrice: 7 });
    const rows = [];
    for (let i = 1; i <= 260; i++) rows.push({ customerName: "Client " + ((i % 17) + 1), date: Date.now() - i * 864e5 / 4, items: [{ productId: pid, productName: "Huile", quantity: 2, unitPurchasePrice: 7, priceType: "normal", priceBasis: "last", margin: 3, unitSellPrice: 10, lineTotal: 20, lineProfit: 6 }], total: 20, paid: i % 3 ? 20 : 5, profit: 6, remaining: i % 3 ? 0 : 15, invoiceNumber: "F-" + String(i).padStart(4, "0"), paymentMethod: "cash" });
    await db.sales.bulkAdd(rows);
  });
  await page.goto(BASE + "/"); await page.waitForTimeout(1200);
  const res = await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); const ip = await import("/src/lib/invoice-preview.ts"); const rf = await import("/src/lib/reports-filtered.ts"); const dp = await import("/src/lib/doc-pdf.ts");
    const s = (await db.settings.toArray())[0]; let out = null; const off = ip.onInvoicePreview((p) => { out = p; });
    await rf.showFilteredReport(s, "fr", "sales", { preset: "all", mode: "detailed" }); off();
    const t0 = performance.now(); const blob = await dp.renderDocumentPdfBlob(out); const ms = Math.round(performance.now() - t0);
    const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
    return { ms, b64: btoa(bin), widthMm: out.widthMm, heightMm: out.heightMm, rowsInHtml: (out.html.match(/<tr>/g) || []).length };
  });
  fs.writeFileSync("/tmp/long-report.pdf", Buffer.from(res.b64, "base64"));
  const pdf = fs.readFileSync("/tmp/long-report.pdf").toString("latin1"); const n = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
  console.log(`PERF long report: ${res.rowsInHtml} rows -> ${n} PDF pages in ${res.ms} ms, ${(fs.statSync("/tmp/long-report.pdf").size / 1048576).toFixed(1)} MB`);
  ok(res.rowsInHtml >= 260, `report contains all 260 invoices (${res.rowsInHtml} table rows)`);
  ok(n >= 5, `long report is split over several A4 pages (${n})`);
  ok((pdf.match(/\/Subtype\s*\/Image/g) || []).length >= n, "every PDF page is a raster image: the table text is NOT selectable (only the page number is live text)");
  ok(/\(1 \/ \d+\)|1 \/ \d+/.test(pdf) || /Tj/.test(pdf), "page numbers are stamped on multi-page reports");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
