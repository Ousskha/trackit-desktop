// Cart visual/usability at several window sizes (Sales + Purchases). BASE=... node e2e/cartlayout.e2e.cjs  [SHOTS=dir]
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5199";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const SIZES = [[1920, 1080], [1366, 768], [1024, 768], [800, 600], [390, 844]];
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async () => {
    const { db } = await import("/src/lib/db.ts"); await db.delete(); await db.open();
    await db.settings.add({ companyName: "T", currency: "DH", language: "en", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0, lowStockThreshold: 5, soundAlerts: false, tileSize: "medium", invoiceFormat: "a4" });
    const uid = await db.users.add({ name: "Admin", role: "admin", active: true, createdAt: Date.now() });
    sessionStorage.setItem("app_session_user_id", String(uid)); localStorage.setItem("app_remember_user_id", String(uid));
    await db.customers.add({ name: "Customer With A Rather Long Business Name SARL", createdAt: 1 }); await db.suppliers.add({ name: "Supplier With A Rather Long Business Name SARL", createdAt: 1 });
    for (let i = 1; i <= 9; i++) await db.products.add({ name: `Product number ${i} with an intentionally very long descriptive name 500ml pack`, category: "C", unit: "Carton", stock: 100, createdAt: i, marginNormal: 4, marginWholesale: 1, marginSpecial: 1, firstPurchasePrice: 1234.5, lastPurchasePrice: 1234.5 });
  });
  for (const [route, label, doneRe, dtest] of [["/sales", "Sales", /Complete sale/, "sale-discount"], ["/purchases", "Purchases", /Record purchase/i, "purchase-discount"]]) {
    for (const [w, h] of SIZES) {
      const tag = `[${label} ${w}x${h}]`;
      await page.setViewportSize({ width: w, height: h });
      await page.goto(BASE + route); await page.waitForTimeout(1200);
      for (let i = 1; i <= 7; i++) { await page.getByText(`Product number ${i} `, { exact: false }).first().click({ timeout: 5000 }).catch(() => {}); }
      await page.waitForTimeout(500);
      // the cart panel is the last <aside> (desktop). On narrow screens it is stacked below the product grid.
      const cart = page.locator("aside").last();
      await cart.scrollIntoViewIfNeeded().catch(() => {});
      if (label === "Purchases") { await cart.getByText(/Select supplier/).first().click(); await page.locator("[role=option]").first().click(); await page.waitForTimeout(200); }
      const disc = page.getByTestId(dtest); await disc.scrollIntoViewIfNeeded().catch(() => {}); await disc.fill("100");
      const btn = page.getByRole("button", { name: doneRe });
      await btn.scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
      const info = await page.evaluate(({ doneSrc }) => {
        const re = new RegExp(doneSrc, "i");
        const btn = [...document.querySelectorAll("button")].find((x) => re.test(x.textContent || ""));
        const r = btn.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const top = document.elementFromPoint(cx, cy);
        const clipped = [...document.querySelectorAll("aside:last-of-type [class*='break-words']")].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
        return { inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, covered: !(top === btn || btn.contains(top)), h: Math.round(r.height), w: Math.round(r.width), clipped, priceClipped: [...document.querySelectorAll('aside:last-of-type .tabular-nums')].filter((e) => e.scrollWidth > e.clientWidth + 1).length, hscroll: document.documentElement.scrollWidth > innerWidth + 2 };
      }, { doneSrc: doneRe.source });
      ok(info.inView && !info.covered && info.h >= 32, `${tag} action button reachable, visible and not covered (${info.w}x${info.h})`);
      ok(info.clipped === 0, `${tag} cart product names not clipped horizontally`);
      ok(info.priceClipped === 0, `${tag} cart prices / line totals not clipped (${info.priceClipped} clipped)`);
      ok(!info.hscroll, `${tag} no page-level horizontal scroll`);
      // summary rows must be reachable by scrolling the cart
      const txt = (await cart.innerText()).replace(/\s+/g, " ");
      for (const k of [/Subtotal|Sous-total/i, /Discount/i, /Total/i, /Paid/i, /Remaining|Reste/i]) {
        if (!k.test(txt)) { ok(false, `${tag} cart shows ${k}`); }
      }
      for (const [lab, loc] of [["payment method", page.getByRole("button", { name: /^Cash$/ }).first()], [label === "Sales" ? "customer selector" : "supplier selector", cart.getByText(label === "Sales" ? /Walk-in customer/ : /supplier/i).first()]]) {
        await loc.scrollIntoViewIfNeeded().catch(() => {});
        const vis = await loc.isVisible().catch(() => false); ok(vis, `${tag} ${lab} accessible`);
      }
      // footer overlap: nothing fixed/sticky should sit over the button (checked via elementFromPoint above)
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${label}-${w}x${h}.png` });
    }
  }
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
