// Direct drag & drop inside the catalogue PREVIEW (mouse + touch), visibility control, PDF follows. BASE=... [OUT=dir] node e2e/catalogue-dnd.e2e.cjs
const { chromium } = require("playwright"); const fs = require("fs");
const BASE = process.env.BASE || "http://localhost:5199"; const OUT = process.env.OUT || "/tmp/cat-dnd"; fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const CATS = { fr: ["Alpha", "Beta", "Gamma"], ar: ["ألف", "باء", "جيم"] };
const run = async (b, lang) => {
  const T = lang, cats = CATS[lang];
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1100 }, hasTouch: true, acceptDownloads: true }); const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/auth");
  await page.evaluate(async ({ cats, lang }) => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "Atlas", currency: "DH", language: lang, saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    for (const [ci, c] of cats.entries()) { await db.categories.add({ name: c, createdAt: ci }); for (let k = 1; k <= 4; k++) await db.products.add({ name: `P${ci + 1}${k}`, category: c, unit: "Pce", stock: 9, createdAt: ci * 10 + k, marginNormal: 3, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 10, lastPurchasePrice: 10 }); }
  }, { cats, lang });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-dnd", { timeout: 40000 });
  await page.getByRole("button", { name: lang === "ar" ? "العربية" : "Français" }).first().click(); await page.waitForTimeout(500);
  const state = () => page.evaluate(() => { const out = []; let cur = null; document.querySelectorAll("[data-testid=cat-preview] .kt-head, [data-testid=cat-preview] .kt-card").forEach((e) => { if (e.classList.contains("kt-head")) { cur = { t: e.querySelector("h2").textContent, p: [] }; out.push(cur); } else if (cur) cur.p.push(e.querySelector(".kt-name").textContent); }); return out.map((s) => s.t + ":" + s.p.join(",")); });
  const center = (sel) => page.evaluate((sel) => { const e = sel.startsWith("name:") ? [...document.querySelectorAll("[data-testid=cat-preview] .kt-dnd[data-pid]")].find((c) => c.querySelector(".kt-name").textContent === sel.slice(5)) : document.querySelector(sel); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, r: r.right, t: r.top, b: r.bottom }; }, sel);
  const card = (n) => "name:" + n;
  const drag = async (fromSel, toSel, side = "start", checkIndicator = false) => {
    const a = await center(fromSel); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 12, a.y + 12, { steps: 4 });
    const t = await center(toSel); const rtl = lang === "ar"; const fx = (side === "start") !== rtl ? t.l + (t.r - t.l) * 0.2 : t.l + (t.r - t.l) * 0.8;
    // re-measure source scroll: moving to target may scroll; use fresh coordinates
    await page.mouse.move(fx, t.y, { steps: 10 }); await page.waitForTimeout(150);
    let ind = null; if (checkIndicator) ind = await page.getByTestId("cat-drop-indicator").count();
    await page.mouse.up(); await page.waitForTimeout(500); return ind;
  };
  const inside = await page.evaluate(() => [...document.querySelectorAll("[data-testid=cat-preview] [data-page]")].every((pg) => { const r = pg.getBoundingClientRect(); const c = pg.querySelector(".kt-card, .kt-cover .mid"); if (!c) return true; const q = c.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1; }));
  ok(inside, `[${T}] preview page content sits inside each page (UI language ${lang})`);
  const s0 = await state(); ok(s0.length === 3 && s0[0].endsWith("P11,P12,P13,P14"), `[${T}] initial preview: ${s0.join(" | ")}`);
  // 1) mouse: reorder inside a section (P14 -> before P11)
  const ind = await drag(card("P14"), card("P11"), "start", true);
  ok(ind === 1, `[${T}] a drop indicator is shown while dragging`);
  let s = await state(); ok(s[0].endsWith("P14,P11,P12,P13"), `[${T}] mouse drag reorders inside a section: ${s[0]}`);
  // 2) mouse: move product across sections (P21 -> before P32 in section 3)
  await drag(card("P21"), card("P32"), "start");
  s = await state(); ok(s[2].includes("P21,P32") && !s[1].includes("P21"), `[${T}] mouse drag moves a product to another section: ${s[2]}`);
  const dbcat = await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.filter((p) => p.name === "P21").first()).category);
  ok(dbcat === cats[1], `[${T}] its real database category is unchanged`);
  // 3) drop onto a section heading = start of that section
  await drag(card("P34"), `[data-testid=cat-preview] .kt-dnd-h[data-sec="${cats[0]}"]`, "start");
  s = await state(); ok(s[0].includes(":P34,P14"), `[${T}] dropping on a section title puts it first: ${s[0]}`);
  // 4) section drag: move section 3 before section 1
  const h3 = `[data-testid=cat-preview] .kt-dnd-h[data-sec="${cats[2]}"]`, h1 = `[data-testid=cat-preview] .kt-dnd-h[data-sec="${cats[0]}"]`;
  await drag(h3, h1, "start");
  s = await state(); ok(s[0].startsWith(cats[2]) && s[1].startsWith(cats[0]), `[${T}] dragging a section heading reorders sections: ${s.map((x) => x.split(":")[0]).join(" > ")}`);
  // 5) hide with the X button, show again from the tray
  await page.evaluate(() => { const c = [...document.querySelectorAll("[data-testid=cat-preview] .kt-dnd[data-pid]")].find((x) => x.querySelector(".kt-name").textContent === "P12"); c.scrollIntoView({ block: "center" }); c.setAttribute("data-hide-me", "1"); }); await page.hover("[data-hide-me] .kt-name"); await page.locator("[data-hide-me] .kt-x").click(); await page.waitForTimeout(400);
  ok(!(await state()).join("|").includes("P12") && await page.getByTestId("cat-hidden").count() === 1, `[${T}] ✕ hides a product (kept in the hidden tray)`);
  ok((await page.evaluate(async () => (await (await import("/src/lib/db.ts")).db.products.count()))) === 12, `[${T}] hidden product is not deleted (12/12 in DB)`);
  await page.getByTestId("cat-show-hidden").first().click(); await page.waitForTimeout(400);
  ok((await state()).join("|").includes("P12"), `[${T}] hidden product shown again`);
  // 6) select none / select all for a whole section (manager)
  await page.getByTestId("cat-manage").click(); await page.waitForTimeout(400);
  await page.getByTestId("cat-sections").locator("div", { hasText: new RegExp("^" + cats[1]) }).first().click();
  await page.getByTestId("cat-select-none").click(); await page.waitForTimeout(300);
  ok(!(await state()).some((x) => x.startsWith(cats[1])), `[${T}] "select none" hides the whole section's products`);
  await page.getByTestId("cat-products").locator("div", { hasText: "P22" }).first().locator("input[type=checkbox]").check(); await page.waitForTimeout(300);
  s = await state(); ok(s.some((x) => x.startsWith(cats[1]) && x.includes("P22") && !x.includes("P23")), `[${T}] only one specific product selected in that section`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  // 7) touch: press & hold then drag (CDP touch events -> pointer events)
  const cdp = await ctx.newCDPSession(page);
  const before = await state(); const src = before.find((x) => x.startsWith(cats[0])).split(":")[1].split(",")[0];
  const second = before.find((x) => x.startsWith(cats[0])).split(":")[1].split(",").slice(-1)[0];
  const t0 = await center(card(second)); const a = await center(card(src)); const t = await center(card(second)); const rtl = lang === "ar";
  const tx = rtl ? t.l + (t.r - t.l) * 0.2 : t.l + (t.r - t.l) * 0.8; // after-half => dropped after the target
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a.x, y: a.y }] }); await page.waitForTimeout(550);
  for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x + (tx - a.x) * i / 8, y: a.y + (t.y - a.y) * i / 8 }] }); await page.waitForTimeout(40); }
  const midInd = await page.getByTestId("cat-drop-indicator").count(); if (process.env.DBG) console.log("DBG", JSON.stringify(await page.getByTestId("cat-drop-indicator").boundingBox()), JSON.stringify({ a, t, tx }), await page.evaluate(() => scrollY));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(500);
  const after = await state(); const secAfter = after.find((x) => x.startsWith(cats[0]));
  ok(midInd === 1 && secAfter !== before.find((x) => x.startsWith(cats[0])), `[${T}] touch press-and-hold + drag moves a product (indicator shown: ${midInd}) ${secAfter}`);
  // quick touch swipe must NOT start a drag (scroll stays possible)
  const snap = JSON.stringify(await state()); const b2 = await center(card(src));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b2.x, y: b2.y }] });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: b2.x, y: b2.y + i * 14 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(500);
  ok(JSON.stringify(await state()) === snap && (await page.getByTestId("cat-drop-indicator").count()) === 0, `[${T}] a quick swipe does not drag or reorder anything`);
  // 8) persistence + the exported PDF follows the arrangement
  await page.waitForTimeout(600); const final = await state(); await page.reload(); await page.waitForSelector("[data-testid=cat-preview] .kt-dnd", { timeout: 30000 }); await page.waitForTimeout(800);
  ok(JSON.stringify(await state()) === JSON.stringify(final), `[${T}] arrangement survives reload`);
  const pages = await page.locator("[data-page]").count();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("cat-pdf").click()]); const pdf = `${OUT}/${T}.pdf`; await dl.saveAs(pdf);
  const raw = fs.readFileSync(pdf).toString("latin1"); const np = (raw.match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(np === pages, `[${T}] PDF pages (${np}) == preview pages (${pages})`);
  try { require("child_process").execSync(`pdftoppm -r 60 -png -f 2 -l 2 "${pdf}" "${OUT}/pdf-${T}"`); } catch {}
  await page.screenshot({ path: `${OUT}/${T}-preview.png` });
  ok(errs.length === 0, `[${T}] no page errors ${errs.slice(0, 2)}`);
};
(async () => { const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); await run(b, "fr"); await run(b, "ar"); console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0); })();
