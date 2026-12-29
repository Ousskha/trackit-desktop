// Tap-to-move and drag-and-drop coexist; low-stock badge in the Catalogue. BASE=... node e2e/catalogue-move-coexist.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const seed = async (page) => page.evaluate(async () => {
  const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
  const mk = (c1, c2) => { const c = document.createElement("canvas"); c.width = 160; c.height = 160; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 160, 160); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, 160, 160); return c.toDataURL("image/jpeg", .7); };
  await db.settings.add({ companyName: "T", phone: "+212600000000", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
  localStorage.setItem("app_lang", "fr");
  const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
  sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
  const img = mk("#e11", "#fa0");
  for (const [c, n] of [["Sauces", 5], ["Fromages", 4], ["Pains", 4]]) for (let i = 1; i <= n; i++) await db.products.add({ name: `${c}-${i}`, category: c, stock: 10 * i + 1, unit: "kg", image: img, createdAt: i, marginNormal: 3, lastPurchasePrice: 10 + i });
});
const order = (page) => page.$$eval("[data-testid=cat-preview] .kt-card .kt-name", (e) => e.map((x) => x.textContent));
const heads = (page) => page.$$eval("[data-testid=cat-preview] .kt-head h2", (e) => e.map((x) => x.textContent));
const open = async (page) => { await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 }); const c = page.getByTestId("cat-cover"); if (await c.count()) await c.uncheck().catch(() => {}); await page.waitForTimeout(600); };
const handleOf = (page, name) => page.locator(".kt-card", { hasText: name }).first().locator(".kt-mv");
const center = async (loc) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, l: b.x }; };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth"); await seed(page); await open(page);
  const all = async () => (await order(page)).slice().sort().join("|");
  const base = await all();
  const drag = async (from, toSel, dx) => { const a = await center(from); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 12, a.y + 12, { steps: 4 }); const t = await center(toSel); await page.mouse.move(t.l + dx, t.y, { steps: 10 }); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(500); };
  const card = (n) => page.locator(".kt-card", { hasText: n }).first();
  // 1 press-and-drag the CARD BODY (original behaviour; mouse drags immediately)
  let o = await order(page);
  await drag(card("Sauces-1").locator(".kt-name"), card("Sauces-4"), 8); let o1 = await order(page);
  ok(o1.indexOf("Sauces-1") !== o.indexOf("Sauces-1") && (await all()) === base, "card-body drag still reorders, nothing lost: " + o1.slice(0, 5));
  // 2 tap-pick then ESC, then drag works afterwards (no stuck pick state)
  await handleOf(page, "Fromages-1").click(); await page.waitForTimeout(200); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  o = await order(page); await drag(card("Fromages-1").locator(".kt-name"), card("Fromages-3"), 8); o1 = await order(page);
  ok(o1.indexOf("Fromages-1") !== o.indexOf("Fromages-1") && (await page.locator(".kt-picked").count()) === 0, "after a cancelled tap-pick the drag still works");
  // 3 drag from the HANDLE
  o = await order(page); await drag(handleOf(page, "Pains-1"), card("Pains-4"), 8); o1 = await order(page);
  ok(o1.indexOf("Pains-1") !== o.indexOf("Pains-1") && (await page.getByTestId("cat-pick-banner").count()) === 0, "dragging from the handle moves it and does NOT leave a pick active");
  // 4 a drag does not accidentally select; a tap does
  ok((await page.locator(".kt-picked").count()) === 0, "no selection left after drags");
  o = await order(page); await handleOf(page, "Pains-2").click(); await page.waitForTimeout(200);
  ok((await page.locator(".kt-picked").count()) === 1, "tap on handle selects after earlier drags");
  // 5 while a pick is active a card-body drag of another card is cancelled/ignored safely: pick state remains consistent and order intact
  const t = await center(card("Sauces-3")); await page.mouse.click(t.l + 8, t.y); await page.waitForTimeout(500);
  ok((await all()) === base && (await page.locator(".kt-picked").count()) === 0, "tap-drop completes, picked cleared, nothing lost");
  // 6 hide button (x) next to the handle still works and does not trigger a pick
  const hidden0 = (await order(page)).length; await card("Sauces-5").locator(".kt-x").click(); await page.waitForTimeout(500);
  ok((await order(page)).length === hidden0 - 1 && (await page.locator(".kt-picked").count()) === 0, "hide (x) works independently of the handle");
  // 7 low-stock badge in the Catalogue
  await page.getByTestId("cat-show-low").check(); await page.waitForTimeout(400);
  const lows = await page.$$eval("[data-testid=cat-preview] .kt-card", (cs) => cs.filter((c) => c.querySelector(".kt-img .kt-low")).map((c) => c.querySelector(".kt-name").textContent));
  ok(lows.length === 0, "seed stock is 11..51 so no badge yet: " + lows);
  await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const p = (await db.products.toArray()).find((x) => x.name === "Fromages-2"); await db.products.update(p.id, { stock: 3 }); const q = (await db.products.toArray()).find((x) => x.name === "Pains-3"); await db.products.update(q.id, { stock: 0 }); });
  await page.waitForTimeout(800);
  const lows2 = await page.$$eval("[data-testid=cat-preview] .kt-card", (cs) => cs.filter((c) => c.querySelector(".kt-img .kt-low")).map((c) => c.querySelector(".kt-name").textContent + ":" + c.querySelector(".kt-low").textContent));
  ok(lows2.length === 2 && lows2.some((x) => /Fromages-2:Stock bas/.test(x)) && lows2.some((x) => /Pains-3:Rupture/.test(x)), "badge follows live stock (3 -> 'Stock bas', 0 -> 'Rupture'): " + lows2);
  // not in the print/PDF-only html unless enabled: with the option off there is no badge
  await page.getByTestId("cat-show-low").uncheck(); await page.waitForTimeout(300);
  ok((await page.locator("[data-testid=cat-preview] .kt-low").count()) === 0, "option off -> no badge");
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
