// Easy moving: handle tap-to-pick + tap-to-drop (mouse and touch), touch drag from the handle, quantity chip. BASE=... node e2e/catalogue-tap-move.e2e.cjs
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
  // ============ desktop (mouse) ============
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth"); await seed(page); await open(page);
  ok((await page.locator("[data-testid=cat-preview] .kt-card .kt-mv").count()) === 13 && (await page.locator("[data-testid=cat-preview] .kt-head .kt-mv").count()) === 3, "every card and every section heading has a visible move handle");
  ok((await page.locator("[data-testid=cat-preview] .kt-qty, [data-testid=cat-preview] .kt-id").count()) === 0, "no number chip by default (neither quantity nor product number)");
  await page.getByTestId("cat-show-qty").check(); await page.waitForTimeout(400);
  const chip = await page.$$eval("[data-testid=cat-preview] .kt-card", (c) => c.slice(0, 2).map((x) => x.querySelector(".kt-qty")?.textContent));
  ok(chip[0] === "11" && chip[1] === "21", "quantity ON: the photo corner shows the stock quantity (11, 21), not the product number: " + chip);
  ok((await page.locator("[data-testid=cat-preview] .kt-id").count()) === 0, "product number is not printed unless explicitly enabled");
  await page.getByTestId("cat-show-qty").uncheck(); await page.waitForTimeout(300);
  // tap-to-pick
  let o = await order(page);
  await handleOf(page, "Sauces-1").click(); await page.waitForTimeout(300);
  ok((await page.getByTestId("cat-pick-banner").count()) === 1 && (await page.locator(".kt-card.kt-picked").count()) === 1, "clicking the handle selects the product: banner + highlighted card (confirmation)");
  ok(/Sauces-1/.test(await page.getByTestId("cat-pick-banner").textContent()), "banner names the selected product");
  const t = await center(page.locator(".kt-card", { hasText: "Sauces-4" }).first());
  await page.mouse.move(t.l + 8, t.y); await page.waitForTimeout(200);
  ok((await page.getByTestId("cat-drop-indicator").count()) === 1, "hovering shows where it will land");
  await page.mouse.click(t.l + 8, t.y); await page.waitForTimeout(500);
  o = await order(page); ok(o.indexOf("Sauces-1") === o.indexOf("Sauces-4") - 1 || o.indexOf("Sauces-1") === 2, "one click on the destination moves it there: " + o.slice(0, 5));
  ok((await page.getByTestId("cat-pick-banner").count()) === 0, "banner disappears after dropping");
  // move to another section by tapping a card of that section
  await handleOf(page, "Pains-2").click(); await page.waitForTimeout(200);
  const f = await center(page.locator(".kt-card", { hasText: "Fromages-1" }).first()); await page.mouse.click(f.l + 8, f.y); await page.waitForTimeout(500);
  const inFr = await page.evaluate(async () => { const { db } = await import("/src/lib/db.ts"); const st = (await db.settings.toArray())[0]; return JSON.stringify(st.catalogues?.[0]?.layout?.placement || st.catalogueLayout?.placement || {}); });
  ok(/Fromages/.test(inFr), "tapping a card of another section moves the product into that section (catalogue only): " + inFr);
  const pr = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.toArray()).filter((p) => p.name === "Pains-2")[0].category);
  ok(pr === "Pains", "the product's real database category is untouched");
  // cancel: button + Escape + toggling the handle
  await handleOf(page, "Pains-3").click(); await page.waitForTimeout(200); await page.getByTestId("cat-pick-cancel").click(); await page.waitForTimeout(200);
  ok((await page.getByTestId("cat-pick-banner").count()) === 0 && (await page.locator(".kt-picked").count()) === 0, "Cancel button clears the selection");
  await handleOf(page, "Pains-3").click(); await page.waitForTimeout(200); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  ok((await page.locator(".kt-picked").count()) === 0, "Escape clears the selection");
  await handleOf(page, "Pains-3").click(); await page.waitForTimeout(200); await handleOf(page, "Pains-3").click(); await page.waitForTimeout(200);
  ok((await page.locator(".kt-picked").count()) === 0, "clicking the same handle again deselects");
  // section move by heading handle
  const h0 = await heads(page);
  await page.locator(".kt-head", { hasText: h0[h0.length - 1] }).first().locator(".kt-mv").click(); await page.waitForTimeout(200);
  const hh = await center(page.locator(".kt-head", { hasText: h0[0] }).first()); await page.mouse.click(hh.l + 30, hh.y); await page.waitForTimeout(500);
  const h1 = await heads(page); ok(h1[0] === h0[h0.length - 1], `section moved by handle: ${h0} -> ${h1}`);
  // mouse drag straight from the handle (no hold, no double press)
  o = await order(page);
  const src = await center(handleOf(page, o[o.length - 1])); await page.mouse.move(src.x, src.y); await page.mouse.down(); await page.mouse.move(src.x + 8, src.y + 8, { steps: 3 });
  const tg = await center(page.locator(".kt-card", { hasText: o[0] }).first()); await page.mouse.move(tg.l + 10, tg.y, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(500);
  const o2 = await order(page); ok(o2[0] === o[o.length - 1] && o2.length === o.length, "dragging from the handle starts at once and drops correctly");
  // manual pages: move to another page by tapping
  await page.getByTestId("cat-pages-enable").click(); await page.waitForTimeout(500);
  const pg = await page.$$eval("[data-testid=cat-preview] .kt-page", (p) => p.map((x) => x.getAttribute("data-mpage")));
  await page.getByTestId("cat-page-add").click(); await page.waitForTimeout(400);
  const n = await page.$$eval("[data-testid=cat-preview] .kt-card .kt-name", (e) => e.length);
  ok(n === 13, "13 products still present after enabling pages");
  ok(errs.length === 0, "no page errors (desktop) " + errs.slice(0, 2).join(";"));
  await ctx.close();

  // ============ phone (touch) ============
  const mctx = await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const m = await mctx.newPage(); m.on("pageerror", (e) => errs.push(e.message)); m.on("dialog", (d) => d.accept());
  await m.goto(BASE + "/auth"); await seed(m); await open(m);
  const hb = await center(handleOf(m, "Sauces-2"));
  ok(hb.w >= 28 && hb.h >= 28, `phone: move handle is a comfortable touch target (${Math.round(hb.w)}x${Math.round(hb.h)} px)`);
  await m.touchscreen.tap(hb.x, hb.y); await m.waitForTimeout(400);
  ok((await m.getByTestId("cat-pick-banner").count()) === 1 && (await m.locator(".kt-card.kt-picked").count()) === 1, "phone: one tap on the handle selects the product (banner + highlight)");
  const tt = await center(m.locator(".kt-card", { hasText: "Sauces-5" }).first());
  await m.touchscreen.tap(tt.l + 6, tt.y); await m.waitForTimeout(600);
  let mo = await order(m); ok(mo.indexOf("Sauces-2") === mo.indexOf("Sauces-5") - 1 || mo.indexOf("Sauces-2") === 3, "phone: one tap on the destination drops it there: " + mo.slice(0, 5));
  // touch drag from the handle with raw touch events (finger down, move, up) — no long press
  const cdp = await mctx.newCDPSession(m);
  const sh = await center(handleOf(m, "Pains-1"));
  const dst = await center(m.locator(".kt-card", { hasText: "Fromages-1" }).first());
  const dsh = await center(handleOf(m, "Pains-1"));
  const pts = (x, y) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(dsh.x, dsh.y) });
  for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(dsh.x + i * 3, dsh.y + i * 3) });
  const dst2 = await center(m.locator(".kt-card", { hasText: "Fromages-1" }).first()).catch(() => dst);
  const dd = await m.evaluate(() => { const e = [...document.querySelectorAll(".kt-card")].find((c) => c.textContent.includes("Fromages-1")); const r = e.getBoundingClientRect(); return { x: r.left + 8, y: r.top + r.height / 2, vis: r.top > 0 && r.bottom < innerHeight }; });
  const ty = dd.vis ? dd.y : dst2.y;
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(dsh.x + (dd.x - dsh.x) * i / 10, dsh.y + (ty - dsh.y) * i / 10) });
  const ghost = await m.evaluate(() => !!document.querySelector("[data-testid=cat-drop-indicator]") || !!document.querySelector(".kt-src"));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await m.waitForTimeout(600);
  ok(ghost, "phone: dragging from the handle starts immediately (ghost/drop indicator while moving, page does not just scroll)");
  const cnt = (await order(m)).length; ok(cnt === 13, "phone: nothing lost after the touch drag (13)");
  ok(errs.length === 0, "no page errors (phone) " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
