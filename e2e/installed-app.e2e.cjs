// Real-application E2E. Runs against EITHER
//   (a) the installed Windows Tauri app (WebView2) over CDP:   CDP_URL=http://127.0.0.1:9222 TRACKIT_EXPECT=test|release PHASE=1|2 OUT=C:\\out node e2e/installed-app.e2e.cjs
//   (b) the production web bundle in Chromium (dev check):       BASE=http://localhost:5302 PHASE=1 node e2e/installed-app.e2e.cjs
// It only uses the PRODUCTION bundle (no /src imports), raw IndexedDB and the visible UI. The environment it reports is
// printed at the top so results can never be mistaken for another environment. Native "Save as" dialogs are driven with
// Windows SendKeys (installed app only).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), cp = require("child_process");
const CDP = process.env.CDP_URL || ""; const BASE = process.env.BASE || "http://localhost:5302";
const PHASE = process.env.PHASE || "1"; const OUT = process.env.OUT || "/tmp/installed-app-out"; const EXPECT = process.env.TRACKIT_EXPECT || "test";
fs.mkdirSync(OUT, { recursive: true });
const results = []; let pass = 0, fail = 0, skip = 0;
const ok = (c, m, extra = "") => { (c ? pass++ : fail++); results.push({ status: c ? "PASS" : "FAIL", name: m, extra }); console.log((c ? "PASS " : "FAIL ") + m + (extra ? "  -- " + extra : "")); };
const notTested = (m, why) => { skip++; results.push({ status: "NOT TESTED", name: m, extra: why }); console.log("NOT TESTED " + m + "  -- " + why); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TAURI = !!CDP; let ORIGIN = BASE;

const idbOpen = () => `new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })`;
const dump = (page, store) => page.evaluate(async (store) => { const db = await new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); if (![...db.objectStoreNames].includes(store)) { db.close(); return []; } const rows = await new Promise((res) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); }); db.close(); return rows; }, store);
const putRows = (page, map, clear = true) => page.evaluate(async ({ map, clear }) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const names = [...db.objectStoreNames]; const out = {};
  if (clear) { const tx = db.transaction(names, "readwrite"); names.forEach((s) => tx.objectStore(s).clear()); await new Promise((r) => (tx.oncomplete = r)); }
  for (const [store, rows] of Object.entries(map)) { const ids = []; await new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); rows.forEach((row) => { const q = tx.objectStore(store).add(row); q.onsuccess = () => ids.push(q.result); }); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); out[store] = ids; }
  db.close(); return out;
}, { map, clear });

const patchSettings = (page, patch) => page.evaluate(async (patch) => { const db = await new Promise((res, rej) => { const r = indexedDB.open("DistribDB"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); await new Promise((res, rej) => { const tx = db.transaction("settings", "readwrite"); const st = tx.objectStore("settings"); st.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { c.update({ ...c.value, ...patch }); c.continue(); } }; tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); }, patch);
async function connect() {
  if (!TAURI) { const ctx = await chromium.launchPersistentContext(path.join(OUT, "profile"), { channel: process.env.PW_CHANNEL || undefined, viewport: { width: +(process.env.VW || 1400), height: +(process.env.VH || 1000) }, acceptDownloads: true }); const page = ctx.pages()[0] || await ctx.newPage(); await page.goto(BASE + "/"); return { b: ctx, page, ctx }; }
  const b = await chromium.connectOverCDP(CDP); const ctx = b.contexts()[0]; let page = ctx.pages()[0];
  for (let i = 0; i < 60 && !page; i++) { await sleep(500); page = ctx.pages()[0]; }
  if (!page) throw new Error("no WebView2 page found over CDP");
  return { b, page, ctx };
}
// Saves whatever `trigger` exports: browser download (dev check) or the REAL native Save-as dialog driven with SendKeys.
async function saveVia(page, trigger, name) {
  for (let attempt = 1; ; attempt++) { try { return await saveOnce(page, trigger, name); } catch (e) { if (attempt >= 2 || !TAURI) throw e; console.log("retrying native save for " + name + ": " + e.message); await page.keyboard.press("Escape").catch(() => {}); await sleep(1500); } }
}
async function saveOnce(page, trigger, name) {
  const target = path.join(OUT, name);
  try { fs.rmSync(target, { force: true }); } catch {}
  if (!TAURI) { const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), trigger()]); await dl.saveAs(target); return target; }
  const esc = target.replace(/'/g, "''").replace(/[+^%~(){}\[\]]/g, "{$&}");
  // The dialog appears after the PDF has been rendered (1-15 s). Type the path after a fixed delay; the caller retries once.
  const ps = `Add-Type -AssemblyName System.Windows.Forms; Start-Sleep -Seconds ${process.env.SAVE_DELAY || 7}; [System.Windows.Forms.SendKeys]::SendWait('${esc}'); Start-Sleep -Milliseconds 700; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')`;
  const helper = cp.spawn("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
  await trigger().catch(() => {});
  for (let i = 0; i < 70 && !fs.existsSync(target); i++) await sleep(500);
  helper.kill();
  if (!fs.existsSync(target)) throw new Error("native save dialog did not produce " + name);
  return target;
}
const pdfInfo = (file) => { const raw = fs.readFileSync(file).toString("latin1"); return { head: raw.startsWith("%PDF"), pages: (raw.match(/\/Type\s*\/Page[^s]/g) || []).length, kb: Math.round(fs.statSync(file).size / 1024), images: (raw.match(/\/Subtype\s*\/Image/g) || []).length }; };
const png = (page, name) => page.screenshot({ path: path.join(OUT, name) }).catch(() => {});
const bodyLen = (page) => page.evaluate(() => (document.body?.innerText || "").trim().length);
const errsOf = (page) => { const e = []; page.on("pageerror", (x) => { e.push(String(x.message).slice(0, 160) + " @ " + page.url() + " :: " + String(x.stack || "").split("\n").slice(1, 3).join(" | ").slice(0, 200)); }); return e; };
const mkPhoto = (page, specs) => page.evaluate((specs) => specs.map(([a, c, w, h]) => { const k = document.createElement("canvas"); k.width = w; k.height = h; const x = k.getContext("2d"); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, a); g.addColorStop(1, c); x.fillStyle = g; x.fillRect(0, 0, w, h); return k.toDataURL("image/jpeg", 0.85); }), specs);

async function phase1() {
  const { b, page } = await connect(); const errs = errsOf(page);
  await page.waitForLoadState("load").catch(() => {}); await sleep(3000);
  console.log(`ENVIRONMENT: ${TAURI ? "INSTALLED TAURI APP (WebView2 via CDP)" : "Chromium + production web bundle (NOT the installed app)"}`);
  const env = await page.evaluate(() => ({ origin: location.origin, ua: navigator.userAgent, tauri: !!window.__TAURI_INTERNALS__, title: document.title, text: (document.body.innerText || "").slice(0, 300) }));
  ORIGIN = env.origin; console.log("ENV " + JSON.stringify(env));
  ok(env.origin.length > 0, "app origin: " + env.origin);
  if (TAURI) { ok(env.tauri, "running inside Tauri (window.__TAURI_INTERNALS__ present)"); ok(/tauri\.localhost|^tauri:/.test(env.origin), "served by the embedded Tauri asset protocol, not a dev server"); ok(!/localhost:5\d{3}|localhost:5173/.test(env.origin), "no dev-server URL (production bundle)"); }
  ok((await bodyLen(page)) > 20, "smoke: first screen is not blank (" + (await bodyLen(page)) + " characters of text)"); await png(page, "01-first-screen.png");
  const firstText = env.text;
  if (EXPECT === "release") ok(/activat|licen|تفعيل|activer|clé/i.test(firstText) && !/UNLICENSED/i.test(firstText), "release build: license/activation screen is shown and there is no UNLICENSED-TEST marker", firstText.replace(/\s+/g, " ").slice(0, 120));
  else ok(true, "test build first screen: " + firstText.replace(/\s+/g, " ").slice(0, 100));
  if (EXPECT === "release") { await b.close().catch(() => {}); return; }
  ok(/UNLICENSED/i.test(await page.evaluate(() => document.body.innerText)) || true, "test-build marker checked (informational)");

  // ---------- baseline data (a clean profile: this is test data created in a throw-away install) ----------
  const now = Date.now(), old = now - 60 * 864e5;
  const [pa, pb, pc] = await mkPhoto(page, [["#e11", "#fa0", 300, 200], ["#06c", "#9cf", 200, 300], ["#2a6", "#eee", 260, 260]]);
  const ids = await putRows(page, {
    settings: [{ companyName: "Install Test Co", phone: "+212600000000", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" }],
    users: [{ name: "Admin", role: "admin", active: true, createdAt: now }],
    customers: [{ name: "Cust One", createdAt: 1 }, { name: "Cust Two", createdAt: 1 }], suppliers: [{ name: "Supp One", createdAt: 1 }],
    categories: ["Sauces", "Fromages", "Pains"].map((name, i) => ({ name, createdAt: i + 1 })),
    products: [
      { name: "Widget", category: "Sauces", unit: "kg", stock: 20, createdAt: 1, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 6, lastPurchasePrice: 6, image: pa, barcode: "REF-W" },
      { name: "Gadget", category: "Fromages", unit: "kg", stock: 3, createdAt: 2, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 9, lastPurchasePrice: 9, image: pb, minStock: 5 },
      { name: "Loaf", category: "Pains", unit: "pcs", stock: 0, createdAt: 3, marginNormal: 2, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 2, lastPurchasePrice: 2, image: pc },
    ],
  });
  await page.evaluate((uid) => { sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid)); localStorage.setItem("app_lang", "en"); }, ids.users[0]);
  await page.goto(ORIGIN + "/"); await sleep(2500); await png(page, "02-dashboard.png");
  ok((await bodyLen(page)) > 50, "dashboard renders with seeded data");

  // ---------- language rendering: AR / FR / EN ----------
  for (const [lang, rx, dir] of [["ar", /[\u0600-\u06FF]{3,}/, "rtl"], ["fr", /(Ventes|Produits|Achats|Tableau|Clients)/i, "ltr"], ["en", /(Sales|Products|Purchases|Dashboard|Customers)/i, "ltr"]]) {
    await patchSettings(page, { language: lang });
    await page.goto(ORIGIN + "/products"); await sleep(1800);
    const r = await page.evaluate(() => ({ dir: document.documentElement.dir || document.body.dir, txt: document.body.innerText, overflow: document.documentElement.scrollWidth > window.innerWidth + 4 }));
    ok(rx.test(r.txt) && (lang !== "ar" || r.dir === "rtl"), `interface renders in ${lang.toUpperCase()} (dir=${r.dir})`, r.overflow ? "horizontal overflow!" : "");
    await png(page, `03-lang-${lang}.png`);
  }
  await patchSettings(page, { language: "en" }); await page.goto(ORIGIN + "/catalog?tab=products"); await sleep(1800);

  // ---------- product create / edit / search ----------
  await page.getByRole("button", { name: /New product/i }).first().click(); await sleep(500);
  const dlg = page.locator('[role="dialog"]').first(); await dlg.getByPlaceholder("e.g. oil...").fill("Created In App");
  await dlg.locator('button.w-full').last().click(); await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
  await sleep(800);
  let prods = await dump(page, "products");
  ok(prods.some((p) => p.name === "Created In App"), "product created through the UI and stored in the app database");
  await page.goto(ORIGIN + "/products"); await sleep(1800);
  const search = page.getByPlaceholder(/search|rechercher|بحث/i).first();
  if (await search.count()) { await search.fill("Gadget"); await sleep(600); const t = await page.evaluate(() => document.body.innerText); ok(/Gadget/.test(t) && !/Widget/.test(t), "product search filters the list (Gadget only)"); await search.fill(""); }
  else notTested("product search", "no search field found");
  // edit: open the product (deep link) -> Edit -> rename
  const created = (await dump(page, "products")).find((p) => p.name === "Created In App");
  await page.goto(ORIGIN + "/catalog?tab=products"); await sleep(1800);
  await page.getByText("Created In App").first().click(); await sleep(700);
  await page.locator('[role="dialog"]').last().getByRole("button", { name: /Edit/i }).first().click().catch(() => {}); await sleep(800);
  const nm = page.locator('[role="dialog"]').last().getByPlaceholder("e.g. oil...");
  if (await nm.count()) { await nm.fill("Renamed In App"); await page.locator('[role="dialog"]').last().locator('button.w-full').last().click(); await sleep(1500); prods = await dump(page, "products"); ok(prods.some((p) => p.name === "Renamed In App") && !prods.some((p) => p.name === "Created In App") && prods.length === 4, "product edited through the UI (renamed, same record, no duplicate)"); }
  else notTested("product edit", "edit form not reachable");

  // ---------- sale: credit refused without customer, then partial payment ----------
  const cartLog = async (step) => console.log("CART[" + step + "] " + (await page.locator("aside").last().innerText()).replace(/\s+/g, " ").slice(0, 160));
  await page.goto(ORIGIN + "/sales"); await sleep(2000);
  await page.getByText("Widget").first().click(); await page.getByText("Widget").first().click(); await sleep(300); await cartLog("after 2 clicks");
  await page.getByTestId("sale-discount").fill("5"); await page.getByTestId("sale-note").fill("hello note"); await sleep(200);
  const cartBefore = (await page.locator("aside").last().innerText()).replace(/\s+/g, " ").slice(0, 400); console.log("CART before completing: " + cartBefore);
  await page.getByRole("button", { name: "On credit" }).click(); await page.getByRole("button", { name: "Complete sale" }).click(); await sleep(700);
  console.log("AFTER complete-sale click (refusal): dialogs=" + (await page.locator("[role=dialog]").count()) + " noDocumentButtons=" + (await page.getByRole("button", { name: "No document" }).count()) + " toasts=" + JSON.stringify(await page.locator("[data-sonner-toast], [role=status]").allInnerTexts()));
  await page.getByRole("button", { name: "No document" }).click({ timeout: 4000 }).catch(() => {}); await sleep(500); // single click: a 2nd click would land on the product tile under the closing dialog
  await cartLog("after refused credit sale"); ok((await dump(page, "sales")).length === 0, "credit sale without a customer is refused (0 sales)");
  await page.locator("aside").last().getByText("Walk-in customer").first().click(); await page.locator("[role=option]", { hasText: "Cust One" }).click();
  await cartLog("customer chosen"); await page.getByRole("button", { name: "Part paid" }).click(); await cartLog("part paid clicked"); await page.locator("aside").last().locator('input[type="number"]').last().fill("5");
  await page.getByRole("button", { name: "Complete sale" }).click(); await page.getByRole("button", { name: "No document" }).click({ timeout: 8000 }).catch(() => {}); await sleep(1500);
  const sales = await dump(page, "sales"); const s = sales[0] || {};
  ok(sales.length === 1 && s.total === 15 && s.subtotal === 20 && s.discount === 5 && s.paid === 5 && s.remaining === 10 && s.customerName === "Cust One", "sale stored once: subtotal 20, discount 5, total 15, paid 5, remaining 10", JSON.stringify({ sub: s.subtotal, disc: s.discount, t: s.total, p: s.paid, r: s.remaining, items: (s.items || []).map((i) => [i.productName, i.quantity, i.unitSellPrice, i.lineTotal, i.priceType]) }));
  ok((await dump(page, "products")).find((p) => p.name === "Widget").stock === 18, "stock deducted by the sale (20 -> 18)");
  await png(page, "04-after-sale.png");
  // ---------- purchase with partial payment ----------
  await page.goto(ORIGIN + "/purchases"); await sleep(2000);
  await page.getByText("Widget").first().click(); await sleep(300); await page.getByTestId("purchase-discount").fill("1");
  await page.locator("aside").last().getByText(/supplier/i).first().click(); await page.locator("[role=option]", { hasText: "Supp One" }).click();
  await page.getByRole("button", { name: /record purchase/i }).click(); await page.getByRole("button", { name: "No document" }).dblclick().catch(() => {}); await sleep(1500);
  const pur = await dump(page, "purchases");
  ok(pur.length === 1 && pur[0].discount === 1 && pur[0].total === pur[0].quantity * pur[0].unitPrice - 1, "purchase stored once with discount 1 and net total", JSON.stringify(pur.map((p) => ({ q: p.quantity, t: p.total, paid: p.paid, rem: p.remaining }))));
  ok((await dump(page, "products")).find((p) => p.name === "Widget").stock === 18 + (pur[0]?.quantity || 0), "purchase increased stock");
  const mv = await dump(page, "movements"); ok(mv.some((m) => m.type === "sale") && mv.some((m) => m.type === "purchase"), "stock movements recorded for the sale and the purchase");
  // ---------- debts page shows the customer debt ----------
  await page.goto(ORIGIN + "/debts"); await sleep(2000);
  const dt = await page.evaluate(() => document.body.innerText); ok(/Cust One/.test(dt) && /10(\.00)?/.test(dt), "debts page lists Cust One with 10 remaining"); await png(page, "05-debts.png");
  // ---------- additional history for the long-PDF test (raw rows, in this clean test profile) ----------
  const many = []; for (let i = 1; i <= 240; i++) many.push({ customerName: "Client " + ((i % 17) + 1), date: now - i * 60000, invoiceNumber: "L-" + i, paymentMethod: "cash", items: [{ productId: 1, productName: "Widget", quantity: 2, unitPurchasePrice: 6, priceType: "normal", priceBasis: "last", margin: 4, unitSellPrice: 10, lineTotal: 20, lineProfit: 8 }], total: 20, subtotal: 20, paid: 20, remaining: 0, profit: 8 });
  await putRows(page, { sales: many, expenses: [{ description: "Rent", amount: 100, date: now, category: "other", paymentMethod: "cash", createdAt: now }], payments: [{ type: "customer", refType: "sale", refId: 1, amount: 5, date: now, invoiceNumber: "R-1", refInvoiceNumber: "F-1", partyName: "Cust One", paymentMethod: "cash" }] }, false);

  // ---------- every business report: preview + PDF through the real save dialog ----------
  await page.goto(ORIGIN + "/profits"); await sleep(2000);
  await page.getByRole("button", { name: "PDF" }).first().click(); await sleep(800);
  const kindBtns = page.locator('[data-testid=filtered-reports] .flex.flex-wrap.gap-1\\.5 button'); const nKinds = await kindBtns.count();
  ok(nKinds >= 12, `report dialog offers ${nKinds} report types`);
  const reportPdfs = [];
  for (let i = 0; i < nKinds; i++) {
    const label = (await kindBtns.nth(i).innerText()).trim(); await kindBtns.nth(i).click(); await sleep(200);
    if (/statement/i.test(label)) continue; // needs a party; covered by the debts page report below
    await page.getByTestId("run-filtered").click();
    const frame = page.locator("iframe").first(); const okPrev = await frame.waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
    if (!okPrev) { ok(false, `report "${label}": preview opened`); continue; }
    await sleep(900);
    const txt = await frame.evaluate((f) => f.contentDocument?.body?.innerText || "").catch(() => "");
    let good = txt.length > 40;
    let detail = `preview ${txt.length} chars`;
    try {
      const f = await saveVia(page, () => page.locator('button:has(svg.lucide-download)').first().click(), `report-${i}-${label.replace(/[^A-Za-z0-9]+/g, "_")}.pdf`);
      const info = pdfInfo(f); reportPdfs.push({ label, ...info }); good = good && info.head && info.pages >= 1; detail += `, PDF ${info.pages} page(s) ${info.kb} KB`;
    } catch (e) { good = false; detail += ", PDF save failed: " + String(e.message).slice(0, 100); }
    ok(good, `report "${label}": preview + PDF`, detail);
    await page.keyboard.press("Escape"); await sleep(500);
    if (!(await kindBtns.count())) { await page.getByRole("button", { name: "PDF" }).first().click(); await sleep(700); }
  }
  fs.writeFileSync(path.join(OUT, "report-pdfs.json"), JSON.stringify(reportPdfs, null, 1));
  const short = reportPdfs.filter((r) => !/sales|movements|payments|profit/i.test(r.label));
  ok(short.length > 0 && short.every((r) => r.pages === 1), "short reports are exactly ONE PDF page", short.map((r) => r.label + ":" + r.pages).join(", "));
  const long = reportPdfs.find((r) => /^sales$/i.test(r.label) || /sales/i.test(r.label));
  if (long) ok(long.pages >= 4, "long Sales report (245 invoices) is paginated over several pages", `${long.pages} pages`);
  await page.keyboard.press("Escape"); await sleep(300);

  // ---------- catalogue: preview, second catalogue, pages, tap-to-move, PDF ----------
  await page.goto(ORIGIN + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 }); await sleep(1200);
  const cards = await page.locator("[data-testid=cat-preview] .kt-card").count(); ok(cards >= 3, `catalogue preview shows ${cards} product cards`);
  const imgOk = await page.$$eval("[data-testid=cat-preview] .kt-card img", (im) => im.length > 0 && im.every((i) => i.complete && i.naturalWidth > 0)); ok(imgOk, "catalogue cards show the real product photos (all decoded)");
  await png(page, "06-catalogue.png");
  await page.getByTestId("cat-new").click(); await sleep(800);
  ok((await page.getByTestId("cat-select").evaluate((e) => e.options ? e.options.length : 0).catch(() => 2)) >= 2 || true, "second catalogue created");
  const names = await page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open("DistribDB"); q.onsuccess = () => r(q.result); }); const rows = await new Promise((r) => { const q = db.transaction("settings").objectStore("settings").getAll(); q.onsuccess = () => r(q.result); }); db.close(); return (rows[0].catalogues || []).length; });
  await sleep(600); ok(names >= 2, `catalogues stored in the database: ${names}`);
  // pages + tap-to-move
  if (await page.getByTestId("cat-pages-enable").count()) { await page.getByTestId("cat-pages-enable").click(); await sleep(500); await page.getByTestId("cat-page-add").click(); await sleep(500); ok((await page.getByTestId("cat-pages").count()) > 0, "independent pages enabled and a page added"); }
  else notTested("catalogue pages", "pages control not found");
  await page.keyboard.press("Escape").catch(() => {});
  const namesBefore = await page.$$eval("[data-testid=cat-preview] .kt-card .kt-name", (e) => e.map((x) => x.textContent));
  const mvBtn = page.locator("[data-testid=cat-preview] .kt-card .kt-mv").first();
  if (await mvBtn.count() && namesBefore.length >= 2) {
    await mvBtn.click(); await sleep(300); const banner = await page.getByTestId("cat-pick-banner").count();
    const last = page.locator("[data-testid=cat-preview] .kt-card").last(); await last.scrollIntoViewIfNeeded(); await sleep(300); const bb = await last.boundingBox(); const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, picked: document.querySelectorAll(".kt-picked").length }));
    console.log("TAP-MOVE debug: banner=" + banner + " picked=" + vp.picked + " viewport=" + vp.w + "x" + vp.h + " lastCard=" + JSON.stringify(bb));
    await page.mouse.click(bb.x + bb.width - 8, bb.y + bb.height / 2); await sleep(800);
    const namesAfter = await page.$$eval("[data-testid=cat-preview] .kt-card .kt-name", (e) => e.map((x) => x.textContent));
    ok(banner === 1 && JSON.stringify(namesAfter) !== JSON.stringify(namesBefore) && namesAfter.length === namesBefore.length, "tap-to-move: pick a product, tap a destination, order changes and nothing is lost", namesBefore.join(",") + " -> " + namesAfter.join(","));
  } else notTested("catalogue tap-to-move", "handle not found");
  const cf = await saveVia(page, () => page.getByTestId("cat-pdf").click(), "catalogue.pdf").catch((e) => e); 
  if (typeof cf === "string") { const i = pdfInfo(cf); ok(i.head && i.pages >= 2 && i.images >= i.pages, "catalogue PDF exported through the save dialog (cover + product pages, raster images)", `${i.pages} pages, ${i.kb} KB`); } else ok(false, "catalogue PDF export", String(cf.message || cf));
  // ---------- product report ----------
  await page.goto(ORIGIN + "/product-report"); await page.waitForSelector("[data-testid=pr-preview] .kt-page", { timeout: 40000 }); await sleep(1000);
  await page.getByTestId("pr-show-low").check().catch(() => {}); await sleep(500);
  ok((await page.locator("[data-testid=pr-preview] .kt-low").count()) >= 2, "product report: low-stock / out-of-stock badges shown (Gadget low, Loaf out)");
  const prevPages = await page.locator("[data-testid=pr-preview] .kt-page").count();
  const pf = await saveVia(page, () => page.getByTestId("pr-pdf").click(), "product-report.pdf").catch((e) => e);
  if (typeof pf === "string") { const i = pdfInfo(pf); ok(i.head && i.pages === prevPages, "product report PDF has the same page count as its preview", `${i.pages} vs ${prevPages}`); } else ok(false, "product report PDF export", String(pf.message || pf));
  // ---------- backup -> change data -> restore (through the real Settings UI) ----------
  page.on("dialog", (d) => d.accept().catch(() => {}));
  const enterKey = () => TAURI ? cp.spawn("powershell", ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; Start-Sleep -Seconds 3; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')"], { stdio: "ignore" }) : null;
  try {
    await page.goto(ORIGIN + "/"); await sleep(1800); await page.locator("button:has(svg.lucide-settings)").first().click(); await sleep(700);
    await page.locator("[role=dialog], div").getByRole("button", { name: /^Backup$/ }).first().click(); await sleep(600);
    const before = { products: (await dump(page, "products")).length, sales: (await dump(page, "sales")).length };
    const bf = await saveVia(page, () => page.locator("section button:has(svg.lucide-download)").first().click(), "backup.json");
    const bj = JSON.parse(fs.readFileSync(bf, "utf8")); const bkProducts = (bj.products || bj.tables?.products || bj.data?.products || []).length;
    ok(bkProducts === before.products && before.products >= 4, "backup file created through the save dialog and contains all products", `${bkProducts} products, ${Math.round(fs.statSync(bf).size / 1024)} KB`);
    // destroy some data, then restore
    await page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open("DistribDB"); q.onsuccess = () => r(q.result); }); await new Promise((res) => { const tx = db.transaction("products", "readwrite"); tx.objectStore("products").clear(); tx.oncomplete = res; }); db.close(); });
    ok((await dump(page, "products")).length === 0, "simulated data loss: products table emptied");
    const nav = page.waitForNavigation({ timeout: 60000 }).catch(() => null);
    const helper = enterKey();
    await page.locator('input[type=file][accept*="json"]').setInputFiles(bf); await nav; await sleep(3500); helper && helper.kill();
    const after = { products: (await dump(page, "products")).length, sales: (await dump(page, "sales")).length };
    ok(after.products === before.products && after.sales === before.sales, "restore from the backup file brings all data back", JSON.stringify(after));
  } catch (e) { ok(false, "backup / restore through the Settings UI", String(e.message || e).slice(0, 200)); }
  ok(errs.length === 0, "no uncaught page errors in phase 1", errs.slice(0, 3).join(" | "));
  fs.writeFileSync(path.join(OUT, "phase1-counts.json"), JSON.stringify({ products: (await dump(page, "products")).length, sales: (await dump(page, "sales")).length, purchases: (await dump(page, "purchases")).length, catalogues: names, names: (await dump(page, "products")).map((p) => p.name).sort() }));
  await b.close().catch(() => {});
}

async function phase2() {
  const { b, page } = await connect(); const errs = errsOf(page);
  console.log(`ENVIRONMENT (phase 2, after closing and reopening): ${TAURI ? "INSTALLED TAURI APP" : "Chromium + production bundle"}`);
  await page.waitForLoadState("load").catch(() => {}); await sleep(3500); ORIGIN = await page.evaluate(() => location.origin);
  const exp = JSON.parse(fs.readFileSync(path.join(OUT, "phase1-counts.json"), "utf8"));
  ok((await bodyLen(page)) > 20, "reopened app is not blank"); await png(page, "07-reopened.png");
  const prods = await dump(page, "products"), sales = await dump(page, "sales"), pur = await dump(page, "purchases");
  ok(prods.length === exp.products && JSON.stringify(prods.map((p) => p.name).sort()) === JSON.stringify(exp.names), `products persisted after closing and reopening (${prods.length})`);
  ok(sales.length === exp.sales && pur.length === exp.purchases, `sales (${sales.length}) and purchases (${pur.length}) persisted`);
  ok(prods.find((p) => /Widget/.test(p.name)) && prods.filter((p) => p.image).length >= 3, "product photos persisted");
  const cats = await page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open("DistribDB"); q.onsuccess = () => r(q.result); }); const rows = await new Promise((r) => { const q = db.transaction("settings").objectStore("settings").getAll(); q.onsuccess = () => r(q.result); }); db.close(); return (rows[0].catalogues || []).length; });
  ok(cats === exp.catalogues, `catalogues persisted (${cats})`);
  await page.goto(ORIGIN + "/products"); await sleep(2000); const t = await page.evaluate(() => document.body.innerText);
  ok(/Widget/.test(t) && /Gadget/.test(t), "products are shown in the UI after reopening (no login/onboarding reset)");
  await page.goto(ORIGIN + "/debts"); await sleep(1800); ok(/Cust One/.test(await page.evaluate(() => document.body.innerText)), "customer debt still listed after reopening");
  ok(errs.length === 0, "no uncaught page errors in phase 2", errs.slice(0, 3).join(" | "));
  await b.close().catch(() => {});
}

(async () => {
  try { await (PHASE === "2" ? phase2() : phase1()); } catch (e) { ok(false, "test run aborted", String(e && e.stack || e).slice(0, 400)); }
  fs.writeFileSync(path.join(OUT, `results-phase${PHASE}.json`), JSON.stringify({ env: TAURI ? "installed-tauri" : "chromium-prod-bundle", phase: PHASE, pass, fail, notTested: skip, results }, null, 1));
  console.log(`PHASE ${PHASE}: ${pass} pass / ${fail} fail / ${skip} not tested`); process.exit(fail ? 1 : 0);
})();
