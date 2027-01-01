// Product Report extras: low-stock badge, second price (%), report-only descriptions, saved-config round trip,
// preview-to-PDF fidelity (pixel comparison when pdftoppm + python PIL exist). BASE=... node e2e/product-report-extras.e2e.cjs
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const num = (t) => parseFloat(String(t).replace(/\s/g, "").replace(",", "."));
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    const mk = (c1, c2) => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 300, 200); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, 300, 200); return c.toDataURL("image/jpeg", 0.85); };
    await db.settings.add({ companyName: "Test Co", phone: "+212600000000", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    const img = mk("#e11", "#fa0");
    // name, category, cost, margin, stock, minStock
    const rows = [["S1", "Sauces", 10, 30, 20], ["S2", "Sauces", 25, 30, 2], ["S3", "Sauces", 5, 30, 0], ["F1", "Fromages", 40, 30, 8, 10], ["F2", "Fromages", 15, 30, 0], ["P1", "Pains", 3, 30, 100], ["P2", "Pains", 1, 30, 3], ["N1", "", 8, 30, 9]];
    for (const [n, c, cost, mg, st, ms] of rows) await db.products.add({ name: n, category: c, stock: st, unit: "kg", image: img, createdAt: 1, marginNormal: mg, lastPurchasePrice: cost, barcode: "REF-" + n, ...(ms ? { minStock: ms } : {}) });
  });
  const before = await page.evaluate(async () => JSON.stringify((await (await import("/src/lib/db.ts")).db.products.toArray()).map((p) => ({ ...p, image: p.image && p.image.length }))));
  await page.goto(BASE + "/product-report"); await page.waitForSelector("[data-testid=pr-preview] .kt-page", { timeout: 40000 });
  const set = async (id, v) => { await page.getByTestId(id).selectOption(v); await page.waitForTimeout(250); };
  const P = "[data-testid=pr-preview]";

  // ---- low-stock badge
  ok((await page.locator(P + " .kt-low").count()) === 0, "badge off by default");
  await page.getByTestId("pr-show-low").check(); await page.waitForTimeout(300);
  const low = await page.$$eval(P + " .kt-card", (cs) => cs.map((c) => ({ n: c.querySelector(".kt-name")?.textContent, b: c.querySelector(".kt-img .kt-low")?.textContent || null, out: !!c.querySelector(".kt-low.out") })));
  const by = Object.fromEntries(low.map((r) => [r.n, r]));
  ok(low.filter((r) => r.b).length === 5, `5 badges on the photo (got ${low.filter((r) => r.b).length})`);
  ok(by.S2.b === "Stock bas" && by.P2.b === "Stock bas", "low stock (default limit 5): S2=2, P2=3 -> 'Stock bas'");
  ok(by.F1.b === "Stock bas" && !by.F1.out, "product's own limit respected: F1 stock 8 <= minStock 10 -> low");
  ok(by.S3.b === "Rupture" && by.F2.b === "Rupture" && by.S3.out, "out of stock -> 'Rupture' (red variant)");
  ok(!by.S1.b && !by.P1.b && !by.N1.b, "healthy stock (20, 100, 9) has no badge");
  // combined with quantity chip: both visible, not overlapping (qty top, badge bottom)
  await page.getByTestId("pr-show-qty").check(); await page.waitForTimeout(300);
  const geo = await page.evaluate((sel) => { const c = [...document.querySelectorAll(sel + " .kt-card")].find((x) => x.querySelector(".kt-low")); const q = c.querySelector(".kt-qty").getBoundingClientRect(), l = c.querySelector(".kt-low").getBoundingClientRect(); return { qb: q.bottom, lt: l.top }; }, P);
  ok(geo.qb <= geo.lt, "quantity chip (top) and badge (bottom) do not overlap");
  // no-photo mode: the badge moves into the info lines instead of disappearing
  await page.getByTestId("pr-show-image").uncheck(); await page.waitForTimeout(300);
  ok((await page.locator(P + " .kt-info .kt-low").count()) === 5, "photos off: badge printed as an info line (5)");
  await page.getByTestId("pr-show-image").check(); await page.waitForTimeout(300);
  // filter low + badge
  await set("pr-stock", "low"); const lowOnly = await page.$$eval(P + " .kt-card .kt-name", (e) => e.map((x) => x.textContent).sort());
  ok(JSON.stringify(lowOnly) === JSON.stringify(["F1", "P2", "S2"]), `stock filter 'low' lists only ${lowOnly.join(",")}`);
  await set("pr-stock", "all");

  // ---- second price in percentage
  await page.getByTestId("pr-prices").selectOption("sale"); await page.waitForTimeout(250);
  ok((await page.locator(P + " .kt-p2, " + P + " .p2i, " + P + " .p2b, " + P + " .p2s").count()) === 0, "second price off by default");
  await page.getByTestId("pr-p2").check(); await page.getByTestId("pr-p2-pct").fill("20"); await page.waitForTimeout(300);
  const pairs = await page.$$eval(P + " .kt-card", (cs) => cs.map((c) => [c.querySelector(".kt-p1 b")?.textContent, c.querySelector(".kt-p2 b")?.textContent]));
  ok(pairs.length === 8 && pairs.every(([a, b2]) => a && b2 && Math.abs(num(b2) - Math.round(num(a) * 1.2 * 100) / 100) < 0.011), "stacked: every card shows main price and price +20% (" + pairs[0].join(" -> ") + ")");
  ok((await page.locator(P + " .kt-p2 i").first().textContent()).includes("+20%"), "default label is '+20%'");
  for (const [style, sel] of [["inline", ".p2i"], ["badge", ".p2b"], ["strike", ".p2s"]]) { await set("pr-p2-style", style); ok((await page.locator(P + " " + sel).count()) === 8, `style '${style}' draws ${sel} on all 8 cards`); }
  await set("pr-p2-style", "stacked"); await page.getByTestId("pr-p2-pct").fill("-10"); await page.getByTestId("pr-p2-label").fill("Promo"); await page.waitForTimeout(300);
  const neg = await page.$$eval(P + " .kt-card", (cs) => [cs[0].querySelector(".kt-p1 b")?.textContent, cs[0].querySelector(".kt-p2 b")?.textContent, cs[0].querySelector(".kt-p2 i")?.textContent]);
  ok(Math.abs(num(neg[1]) - Math.round(num(neg[0]) * 0.9 * 100) / 100) < 0.011 && neg[2] === "Promo", "negative % (discount) with custom label 'Promo'");
  await page.getByTestId("pr-p2-label").fill(""); await page.getByTestId("pr-p2-pct").fill("20");
  await set("pr-prices", "purchase"); ok((await page.locator(P + " .kt-p2").count()) === 0, "purchase-only prices: no percentage price (it applies to the selling price)");
  await set("pr-prices", "none"); ok((await page.locator(P + " .kt-p2").count()) === 0, "no prices: no percentage price");
  await set("pr-prices", "both"); const both = await page.locator(P + " .kt-p2").count(); ok(both === 8, "both prices: percentage price on the selling price, purchase line kept (" + both + ")");
  await set("pr-prices", "sale");

  // ---- descriptions (report-only notes)
  await page.getByTestId("pr-show-desc").check(); await page.waitForTimeout(300);
  const ids = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.toArray()).map((p) => [p.id, p.name]));
  const s1 = ids.find((r) => r[1] === "S1")[0], f2 = ids.find((r) => r[1] === "F2")[0];
  await page.getByTestId(`pr-note-${s1}`).fill("Bouteille 1L"); await page.getByTestId(`pr-note-${f2}`).fill("Carton de 12"); await page.waitForTimeout(300);
  const notes = await page.$$eval(P + " .kt-note", (e) => e.map((x) => x.textContent));
  ok(notes.includes("Bouteille 1L") && notes.includes("Carton de 12"), "notes appear on the cards: " + notes.join(" | "));
  const noteCards = await page.$$eval(P + " .kt-card", (cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.height), c.scrollHeight <= c.clientHeight + 1]; }));
  ok(new Set(noteCards.map((r) => r[0])).size === 1 && noteCards.every((r) => r[1]), "all cards keep one height and nothing is clipped with notes on");
  // saved configuration keeps notes/p2/low
  await page.getByTestId("pr-name").fill("Extras"); await page.getByTestId("pr-save").click(); await page.waitForTimeout(700);
  const stored = await page.evaluate(async () => { const s = (await (await import("/src/lib/db.ts")).db.settings.toArray())[0]; const r = (s.productReports || []).find((x) => x.name === "Extras"); return r && r.config; });
  ok(stored && stored.p2 === true && stored.style.p2Pct === 20 && stored.show.low === true && stored.show.desc === true && Object.values(stored.notes).includes("Bouteille 1L"), "saved configuration stores p2 %, low badge and notes");
  await page.reload(); await page.waitForSelector(P + " .kt-page", { timeout: 40000 });
  await page.getByTestId("pr-saved").selectOption({ label: "Extras" }); await page.waitForTimeout(500);
  ok((await page.locator(P + " .kt-note").count()) === 2 && (await page.locator(P + " .kt-p2").count()) === 8 && (await page.locator(P + " .kt-low").count()) === 5, "after reload + load: notes (2), percentage price (8), badges (5) restored");
  // an OLD saved config (without the new fields) still loads
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const s = (await db.settings.toArray())[0]; const old = { id: "old1", name: "Ancienne", config: { mode: "all", categories: [], productIds: [], basis: "sale", stock: "all", prices: "sale", show: { image: true, name: true, sku: false, cat: false, unit: true, qty: false }, groupByCategory: true, style: { format: "a4", orientation: "portrait", cols: 3, imageSize: "m", spacing: "normal", margin: "m", cover: false, title: "", subtitle: "", footer: "" } } }; await db.settings.update(s.id, { productReports: [...(s.productReports || []), old] }); });
  await page.reload(); await page.waitForSelector(P + " .kt-page", { timeout: 40000 });
  await page.getByTestId("pr-saved").selectOption({ label: "Ancienne" }); await page.waitForTimeout(500);
  ok((await page.locator(P + " .kt-card").count()) === 8 && (await page.locator(P + " .kt-low").count()) === 0, "old saved configuration (no new fields) loads without error");

  // ---- preview-to-PDF fidelity
  await page.getByTestId("pr-saved").selectOption({ label: "Extras" }); await page.waitForTimeout(500);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("pr-pdf").click()]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prx-")); const pdf = path.join(tmp, "r.pdf"); await dl.saveAs(pdf);
  const buf = fs.readFileSync(pdf); const pdfPages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  const prevPages = await page.locator(P + " .kt-page").count();
  ok(pdfPages === prevPages, `PDF page count ${pdfPages} = preview page count ${prevPages}`);
  let haveTools = true; try { cp.execSync("pdftoppm -v", { stdio: "ignore" }); cp.execSync("python3 -c 'import PIL'", { stdio: "ignore" }); } catch { haveTools = false; }
  if (haveTools) {
    const shot = path.join(tmp, "prev.png");
    await page.locator(P + " [data-page='1']").screenshot({ path: shot });
    cp.execSync(`pdftoppm -r 80 -f 1 -l 1 -png "${pdf}" "${path.join(tmp, "pdf")}"`);
    const png = fs.readdirSync(tmp).find((f) => f.startsWith("pdf") && f.endsWith(".png"));
    const out = cp.execSync(`python3 -c "
import sys
from PIL import Image, ImageChops, ImageStat
a=Image.open(sys.argv[1]).convert('RGB'); b=Image.open(sys.argv[2]).convert('RGB')
W=420; a=a.resize((W,int(W*a.height/a.width))); b=b.resize((W,int(W*b.height/b.width)))
print(round(a.height/b.height,3), round(sum(ImageStat.Stat(ImageChops.difference(a,b.resize(a.size))).mean)/3,2))
" "${shot}" "${path.join(tmp, png)}"`).toString().trim().split(" ");
    ok(Math.abs(parseFloat(out[0]) - 1) < 0.02, `PDF page 1 and preview have the same proportions (ratio ${out[0]})`);
    ok(parseFloat(out[1]) < 14, `PDF page 1 matches preview pixels (mean diff ${out[1]}/255)`);
  } else console.log("SKIP pixel fidelity (pdftoppm or PIL not available on this machine)");
  const hdr = await page.locator(P + " .kt-run span").first().innerText();
  ok(/Rapport produits/.test(hdr) && !/Catalogue/i.test(hdr), "running header says 'Rapport produits', not 'Catalogue': " + hdr);
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2));
  const after = await page.evaluate(async () => JSON.stringify((await (await import("/src/lib/db.ts")).db.products.toArray()).map((p) => ({ ...p, image: p.image && p.image.length }))));
  ok(after === before, "product data untouched by the report");
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
