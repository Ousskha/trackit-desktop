// Every business report (14 kinds x summary/detailed) exports to a real PDF; checks pages, non-blank raster, and preview-to-PDF pixel fidelity (when pdftoppm+PIL exist).
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };



(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "Test Co", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "en");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const now = Date.now(), old = now - 60 * 864e5;
    const oil = await db.products.add({ name: "Oil", category: "Food", unit: "L", stock: 40, createdAt: 1, marginNormal: 3, lastPurchasePrice: 7, firstPurchasePrice: 7 });
    const box = await db.products.add({ name: "Box", category: "Packaging", unit: "pcs", stock: 3, createdAt: 1, marginNormal: 1, lastPurchasePrice: 2, firstPurchasePrice: 2 });
    const rice = await db.products.add({ name: "Rice", category: "Food", unit: "kg", stock: 0, createdAt: 1, marginNormal: 2, lastPurchasePrice: 5, firstPurchasePrice: 5 });
    const alice = await db.customers.add({ name: "Alice", createdAt: 1 }), bob = await db.customers.add({ name: "Bob", createdAt: 1 }), carol = await db.customers.add({ name: "Carol", createdAt: 1 });
    const supA = await db.suppliers.add({ name: "SupA", createdAt: 1 }), supB = await db.suppliers.add({ name: "SupB", createdAt: 1 });
    const line = (pid, nm, q, buy, sell) => ({ productId: pid, productName: nm, quantity: q, unitPurchasePrice: buy, priceType: "normal", priceBasis: "last", margin: sell - buy, unitSellPrice: sell, lineTotal: q * sell, lineProfit: q * (sell - buy) });
    const S = (o) => db.sales.add({ date: now, paymentMethod: "cash", ...o });
    const s1 = await S({ customerId: alice, customerName: "Alice", items: [line(oil, "Oil", 3, 7, 10)], total: 30, paid: 10, profit: 9, remaining: 20, invoiceNumber: "F-1" });
    await S({ customerId: bob, customerName: "Bob", items: [line(box, "Box", 10, 2, 3)], total: 30, paid: 30, profit: 10, remaining: 0, invoiceNumber: "F-2", paymentMethod: "transfer" });
    await S({ customerId: alice, customerName: "Alice", date: old, items: [line(oil, "Oil", 2, 7, 10)], total: 20, paid: 0, profit: 6, remaining: 20, invoiceNumber: "F-3" });
    await S({ customerId: bob, customerName: "Bob", items: [line(oil, "Oil", 5, 7, 10)], total: 0, paid: 0, profit: 0, remaining: 0, invoiceNumber: "F-4", voided: { at: now, reason: "wrong invoice", original: { total: 50 } } });
    await S({ customerId: carol, customerName: "Carol", items: [line(rice, "Rice", 50, 3, 5)].map((l) => ({ ...l, lineProfit: 30, unitPurchasePrice: 4.4, margin: .6 })), total: 100, paid: 0, profit: 30, remaining: 100, invoiceNumber: "F-5" });
    const p1 = await db.purchases.add({ productId: oil, supplierId: supA, quantity: 10, unitPrice: 7, total: 70, paid: 30, remaining: 40, date: now, groupId: 1, invoiceNumber: "A-1", paymentMethod: "cheque" });
    await db.purchases.add({ productId: box, supplierId: supB, quantity: 50, unitPrice: 2, total: 100, paid: 100, remaining: 0, date: now, groupId: 2, invoiceNumber: "B-1", paymentMethod: "cash" });
    await db.payments.add({ type: "customer", refType: "sale", refId: s1, amount: 5, date: now, invoiceNumber: "R-1", refInvoiceNumber: "F-1", partyName: "Alice", paymentMethod: "cash", balanceAfter: 20 });
    await db.payments.add({ type: "customer", refType: "sale", refId: s1, amount: 10, date: now, invoiceNumber: "R-3", refInvoiceNumber: "F-1", partyName: "Alice", kind: "return_credit" });
    await db.payments.add({ type: "supplier", refType: "purchase", refId: p1, amount: 5, date: now, invoiceNumber: "R-2", refInvoiceNumber: "A-1", partyName: "SupA", paymentMethod: "cash", balanceAfter: 40 });
    await db.expenses.add({ description: "Rent", amount: 100, date: now, category: "other", paymentMethod: "cash", createdAt: now });
    await db.movements.add({ productId: oil, productName: "Oil", type: "purchase", quantity: 10, stockBefore: 30, stockAfter: 40, date: now, unitCost: 7, reference: "A-1", partyName: "SupA" });
    await db.movements.add({ productId: box, productName: "Box", type: "purchase", quantity: 50, stockBefore: 0, stockAfter: 50, date: now, unitCost: 2, reference: "B-1" });
    await db.movements.add({ productId: box, productName: "Box", type: "sale", quantity: 10, stockBefore: 50, stockAfter: 40, date: now, reference: "F-2", partyName: "Bob" });
    await db.movements.add({ productId: box, productName: "Box", type: "adjustment", quantity: 37, stockBefore: 40, stockAfter: 3, date: now, note: "count" });
    await db.stockDocs.add({ number: "SD-1", kind: "customer_return", date: now, createdAt: now, items: [{ productId: oil, productName: "Oil", quantity: 1, unitValue: 10, lineTotal: 10, stockBefore: 40, stockAfter: 41, condition: "resalable" }], total: 10, refType: "sale", refId: s1, refNumber: "F-1", partyType: "customer", partyId: alice, partyName: "Alice", appliedToDebt: 10, cashSettlement: 0 });
    await db.stockDocs.add({ number: "SD-2", kind: "supplier_return", date: now, createdAt: now, items: [{ productId: box, productName: "Box", quantity: 5, unitValue: 2, lineTotal: 10, stockBefore: 8, stockAfter: 3, condition: "resalable" }], total: 10, refType: "purchase", refId: p1, refNumber: "A-1", partyType: "supplier", partyId: supB, partyName: "SupB", appliedToDebt: 0, cashSettlement: 10 });
  });
  await page.goto(BASE + "/"); await page.waitForTimeout(1500);
  const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "brp-"));
  let haveTools = true; try { cp.execSync("pdftoppm -v", { stdio: "ignore" }); cp.execSync("python3 -c 'import PIL'", { stdio: "ignore" }); } catch { haveTools = false; }
  const kinds = ["sales", "purchases", "expenses", "debts", "profit", "parties", "statement", "performance", "cash", "movements", "stockperf", "returns", "payments", "valuation"];
  let idx = 0;
  for (const kind of kinds) for (const mode of ["detailed", "summary"]) {
    const r = await page.evaluate(async ({ kind, mode }) => {
      const { db } = await import("/src/lib/db.ts"); const ip = await import("/src/lib/invoice-preview.ts"); const rf = await import("/src/lib/reports-filtered.ts"); const dp = await import("/src/lib/doc-pdf.ts");
      const s = (await db.settings.toArray())[0]; let out = null; const off = ip.onInvoicePreview((p) => { out = p; });
      const f = { preset: "all", mode }; if (kind === "statement") f.customerId = (await db.customers.toArray()).find((c) => c.name === "Alice").id;
      try { await rf.showFilteredReport(s, "en", kind, f); } finally { off(); }
      if (!out) return { err: "no preview payload" };
      const blob = await dp.renderDocumentPdfBlob(out); const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
      return { b64: btoa(bin), html: out.html, widthMm: out.widthMm, title: out.title, filename: out.filename, doc: dp.buildDocDocument(out) };
    }, { kind, mode }).catch((e) => ({ err: String(e.message || e) }));
    if (r.err) { ok(false, `${kind}/${mode}: ${r.err}`); continue; }
    const file = path.join(tmp, `${kind}-${mode}.pdf`); fs.writeFileSync(file, Buffer.from(r.b64, "base64"));
    const raw = fs.readFileSync(file).toString("latin1"); const pages = (raw.match(/\/Type\s*\/Page[^s]/g) || []).length;
    let good = raw.startsWith("%PDF") && pages === 1 && /\.pdf$/.test(r.filename) && (r.html.length > 500);
    let detail = `${pages} page(s), ${(fs.statSync(file).size / 1024).toFixed(0)} KB`;
    if (haveTools) {
      cp.execSync(`pdftoppm -r 50 -f 1 -l 1 -png "${file}" "${path.join(tmp, kind + mode)}"`);
      const png = fs.readdirSync(tmp).find((x) => x.startsWith(kind + mode) && x.endsWith(".png"));
      const sd = parseFloat(cp.execSync(`python3 -c "
import sys
from PIL import Image, ImageStat
i=Image.open(sys.argv[1]).convert('L'); print(round(ImageStat.Stat(i).stddev[0],1))" "${path.join(tmp, png)}"`).toString());
      good = good && sd > 8; detail += `, raster contrast ${sd}`;
      // fidelity: screenshot the same document HTML in a browser and compare the top of page 1
      if (idx++ % 7 === 0) {
        const p2 = await page.context().newPage(); await p2.setViewportSize({ width: Math.round(r.widthMm * 3.7795), height: 1400 }); await p2.setContent(r.doc); await p2.waitForTimeout(500);
        const shot = path.join(tmp, `shot-${kind}-${mode}.png`); await p2.screenshot({ path: shot, clip: { x: 0, y: 0, width: Math.round(r.widthMm * 3.7795), height: 400 } }); await p2.close();
        const diff = parseFloat(cp.execSync(`python3 -c "
import sys
from PIL import Image, ImageChops, ImageStat
a=Image.open(sys.argv[1]).convert('L'); b=Image.open(sys.argv[2]).convert('L')
# compare the KPI/title area: same width, top 35% of the PDF page vs top of the screenshot scaled to the page width
W=500; a=a.resize((W,int(a.height*W/a.width))); b=b.resize((W,int(b.height*W/b.width)))
h=min(a.height,b.height,120); d=ImageChops.difference(a.crop((0,0,W,h)),b.crop((0,0,W,h))); print(round(ImageStat.Stat(d).mean[0],1))" "${shot}" "${path.join(tmp, png)}"`).toString());
        detail += `, header pixel diff vs HTML ${diff}/255`; good = good && diff < 60;
      }
    }
    ok(good, `${kind}/${mode}: valid PDF — ${detail}`);
  }
  if (!haveTools) console.log("SKIP raster checks (pdftoppm or PIL missing)");
  console.log(`PDFs kept in ${tmp}`);
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
