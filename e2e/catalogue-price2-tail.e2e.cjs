// Second (percentage) price + lone-tail merge. BASE=... node e2e/catalogue-price2-tail.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/auth");
  // ---- pure layout sweep
  const sw = await page.evaluate(async () => {
    const m = await import("/src/lib/catalogue/model.ts");
    const mk = (c, k) => ({ key: c, category: c, items: Array.from({ length: k }, (_, i) => ({ id: c + i, name: c + i, price: 5 })) });
    const res = { lone: { off: 0, on: 0 }, bad: [], merged: 0, cases: 0 };
    const lone = (pages) => { let n = 0; pages.forEach((p, pi) => { if (pi === 0) return; const b = p.blocks; if (b[0]?.kind === "continued" && b.filter((x) => x.kind === "row").length === 1 && b.find((x) => x.kind === "row").items.length === 1) n++; }); return n; };
    for (const cols of [2, 3, 4, 5]) for (let n = 1; n <= 61; n++) for (const pre of [0, 7, 14]) {
      const secs = [...(pre ? [mk("P", pre)] : []), mk("A", n)];
      const flat = (pages) => pages.flatMap((p) => p.blocks).filter((b) => b.kind === "row").flatMap((b) => b.items.map((i) => i.id)).join();
      const gOn = m.geometry({ cols, show: { cost: false }, mergeTail: true }), gOff = m.geometry({ cols, show: { cost: false }, mergeTail: false });
      const on = m.paginate(secs, gOn, []), off = m.paginate(secs, gOff, []);
      res.cases++; res.lone.off += lone(off); res.lone.on += lone(on);
      if (flat(on) !== flat(off) || flat(on) !== secs.flatMap((s) => s.items.map((i) => i.id)).join()) res.bad.push({ cols, n, pre, why: "order/loss" });
      for (const p of on) for (const bl of p.blocks) if (bl.kind === "row") { if (bl.items.length > cols) res.merged++; if (bl.items.length > cols + 1) res.bad.push({ cols, n, pre, why: "too wide" }); }
    }
    return res;
  });
  ok(sw.bad.length === 0, `sweep ${sw.cases} layouts: order kept, nothing lost/duplicated ${JSON.stringify(sw.bad.slice(0, 2))}`);
  ok(sw.merged > 0 && sw.lone.on <= sw.lone.off, `lone tail row on a new page: ${sw.lone.off} cases without merge -> ${sw.lone.on} with merge (${sw.merged} merged rows)`);
  ok(sw.lone.on === 0, `no lone single product left alone at the top of a continuation page (${sw.lone.on})`);
  // ---- UI
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", phone: "+212600000000", currency: "DH", language: "fr", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "md" });
    localStorage.setItem("app_lang", "fr");
    const uid = await db.users.add({ name: "A", role: "admin", active: true, createdAt: 1 });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    for (let i = 1; i <= 10; i++) await db.products.add({ name: "Conserve-" + i, category: "Conserves", stock: 10, unit: "boite", createdAt: i, marginNormal: 3, lastPurchasePrice: 7 });
  });
  await page.goto(BASE + "/catalogue-pdf"); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 });
  const cov = page.getByTestId("cat-cover"); if (await cov.count()) await cov.uncheck().catch(() => {});
  const txt = () => page.$eval("[data-testid=cat-preview]", (e) => e.textContent);
  ok((await page.locator("[data-testid=cat-preview] .kt-p2, [data-testid=cat-preview] .p2b, [data-testid=cat-preview] .p2i, [data-testid=cat-preview] .p2s").count()) === 0, "second price is off by default");
  await page.getByTestId("cat-show-price2").check(); await page.waitForTimeout(400);
  ok((await page.getByTestId("cat-p2").count()) === 1, "second-price controls appear");
  await page.getByTestId("cat-p2-pct").fill("20"); await page.waitForTimeout(400);
  ok((await page.locator("[data-testid=cat-preview] .kt-p2").count()) === 10 && /\+20%/.test(await txt()) && /12[,.]00/.test(await txt()), "stacked: +20% label and 10.00 -> 12.00 on every card");
  const fits = await page.evaluate(() => { const p = document.querySelector("[data-testid=cat-preview] .kt-price"); return p.scrollHeight <= p.clientHeight + 1; });
  ok(fits, "second price fits inside the price area (no clipping)");
  await page.getByTestId("cat-p2-pct").fill("-10"); await page.waitForTimeout(400);
  ok(/−10%/.test(await txt()) && /9[,.]00/.test(await txt()), "negative percentage = discount (-10% -> 9.00)");
  for (const [st, sel] of [["inline", ".p2i"], ["badge", ".p2b"], ["strike", ".p2s"]]) {
    await page.getByTestId("cat-p2-style").selectOption(st); await page.waitForTimeout(350);
    ok((await page.locator(`[data-testid=cat-preview] ${sel}`).count()) === 10, `style '${st}' renders on every card`);
  }
  await page.getByTestId("cat-p2-style").selectOption("badge"); await page.getByTestId("cat-p2-label").fill("Gros"); await page.waitForTimeout(350);
  ok(/Gros · 9[,.]00/.test(await txt()), "custom label");
  await page.waitForTimeout(800); await page.reload(); await page.waitForSelector("[data-testid=cat-preview] .kt-page", { timeout: 40000 }); await page.waitForTimeout(500);
  ok((await page.locator("[data-testid=cat-preview] .p2b").count()) === 10, "second-price settings persist after reload");
  const np = await page.locator("[data-testid=cat-preview] .kt-page").count();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByTestId("cat-pdf").click()]);
  await dl.saveAs("/tmp/p2.pdf"); const pdf = require("fs").readFileSync("/tmp/p2.pdf").toString("latin1");
  ok((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length === np, "PDF page count equals preview");
  const rows = () => page.$$eval("[data-testid=cat-preview] .kt-row", (r) => r.map((x) => x.children.length));
  const a = await rows(); await page.getByTestId("cat-merge-tail").uncheck(); await page.waitForTimeout(400); const c = await rows();
  ok(a.reduce((x, y) => x + y, 0) === 10 && c.reduce((x, y) => x + y, 0) === 10, "10 products in both modes: " + a + " / " + c);
  ok(errs.length === 0, "no page errors " + errs.slice(0, 2).join(";"));
  console.log(`${pass} pass / ${fail} fail`); await b.close(); process.exit(fail ? 1 : 0);
})();
