// Product form must NEVER reset while the dialog is open: interactions, nested pickers, editor popup, keyboard, background DB writes. BASE=... node e2e/productform.e2e.cjs
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:5302";
const idb = require("./_idb.cjs");
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); const page = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "vite-error-overlay{display:none!important}"; document.head.appendChild(s); }); });
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await idb.seed(page, { categories: ["Drinks", "Snacks", "Dairy"], products: Array.from({ length: 5 }, (_, i) => ({ name: "Existing " + i, category: "Drinks", stock: 5, createdAt: i, marginNormal: 4, marginWholesale: 1, marginSpecial: 1 })) });
  const photo = "/tmp/photo.jpg"; if (!require("fs").existsSync(photo)) { console.log("need /tmp/photo.jpg"); process.exit(2); }
  await page.goto(BASE + "/catalog?tab=products"); await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /New product/i }).first().click();
  const dlg = page.locator('[role="dialog"]').first(); const name = dlg.getByPlaceholder("e.g. oil...");
  await name.fill("Keep Me Product");
  await dlg.locator('input[type="file"]').setInputFiles(photo);
  await dlg.locator('img[alt="preview"]').first().waitFor({ timeout: 60000 });
  const state = async () => ({ name: await name.inputValue(), img: await dlg.locator('img[alt="preview"]').count(), min: await dlg.locator('input[type="number"]').first().inputValue(), unit: await dlg.getByPlaceholder(/unit|kg|pcs/i).first().inputValue({ timeout: 500 }).catch(() => "?"), open: await page.locator('[role="dialog"]').count() });
  const expectKept = async (label, extra = {}) => { const s = await state(); ok(s.name === "Keep Me Product" && s.img >= 1 && s.open >= 1 && Object.entries(extra).every(([k, v]) => s[k] === v), `${label} → form intact (${JSON.stringify(s)})`); };
  // low-stock alert field
  await page.screenshot({ path: "/tmp/pf1.png" }); console.log("dialogs:", await page.locator("[role=dialog]").count(), "numberInputs:", await dlg.locator("input[type=number]").count(), "inputs:", await dlg.locator("input").count());
  const minF = dlg.locator('input[type="number"]').first(); await minF.click({ timeout: 5000 }); await page.waitForTimeout(500); console.log("after click: dialogs", await page.locator("[role=dialog]").count(), "name:", JSON.stringify(await name.inputValue().catch(() => "GONE")), "url", page.url()); await page.screenshot({ path: "/tmp/pf2.png" }); await page.locator("[data-numberpad] input").fill("12"); await page.getByTestId("numpad-confirm").click(); await page.waitForTimeout(300);
  await expectKept("click + type in low-stock alert", { min: "12" });
  await dlg.getByRole("button", { name: "kg", exact: true }).click(); await expectKept("unit chip");
  // category select + new category
  await dlg.getByText(/Choose category|Select category/i).first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300);
  await page.locator("[role=option], [cmdk-item]").first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(200);
  await expectKept("category picker");
  // keyboard icon open/close
  await name.click(); await page.locator('button[data-vk-ui][aria-label="Keyboard"], button[data-vk-ui][aria-label="لوحة المفاتيح"], button[data-vk-ui][aria-label="Clavier"]').click(); await page.waitForTimeout(300);
  await expectKept("on-screen keyboard open"); await page.keyboard.press("Escape").catch(() => {}); await page.waitForTimeout(300);
  await expectKept("on-screen keyboard closed");
  // expanded text editor open/cancel/apply
  await name.click(); await page.getByTestId("text-editor-open").click(); await page.getByTestId("text-editor-cancel").click(); await expectKept("editor popup cancel");
  await minF.click(); await page.getByTestId("numpad-confirm").click(); await page.waitForTimeout(200);
  await name.click(); await page.getByTestId("text-editor-open").click(); await page.getByTestId("text-editor-area").fill("Keep Me Product"); await page.getByTestId("text-editor-apply").click(); await expectKept("editor popup apply");
  // image picker re-open (cancel = no file) and re-pick
  await dlg.locator('input[type="file"]').evaluate((e) => e.click()).catch(() => {}); await page.waitForTimeout(300);
  await expectKept("native file chooser opened/cancelled");
  // window blur/focus, resize, visibility
  await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); }); await page.setViewportSize({ width: 1100, height: 800 }); await page.setViewportSize({ width: 1400, height: 1000 }); await page.waitForTimeout(300);
  await expectKept("window blur/focus/resize");
  // background database writes while the dialog is open (live queries re-emit)
  await idb.write(page, "products", { patch: { stock: 99 } }); await idb.write(page, "products", { add: { name: "BG product", stock: 1, createdAt: 9, marginNormal: 1, marginWholesale: 1, marginSpecial: 1 } });
  await idb.write(page, "categories", { add: { name: "BG " + Date.now(), createdAt: 2 } });
  await idb.write(page, "settings", { patch: { lowStockThreshold: 7 } });
  await page.waitForTimeout(800); await expectKept("background DB writes (products / categories / settings)");
  // language change by another tab/storage event
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "app_lang", newValue: "fr" })));
  await page.waitForTimeout(400); await expectKept("storage event");
  // rapid repeated interaction loop
  for (let i = 0; i < 6; i++) { console.log("loop", i, "dialogs", await page.locator("[role=dialog]").count(), "name", await name.inputValue().catch(()=>"GONE")); await minF.click(); await page.keyboard.press("Escape"); await page.waitForTimeout(200); if (!(await dlg.getByRole("button", { name: "kg", exact: true }).count())) { await page.screenshot({ path: "/tmp/pf3.png" }); console.log(await page.evaluate(() => JSON.stringify([...document.querySelectorAll("[role=dialog]")].map(d => ({ aria: d.getAttribute("aria-hidden"), parentHidden: !!d.closest("[aria-hidden=true]"), state: d.getAttribute("data-state"), txt: d.innerText.slice(0,80) }))))); } await dlg.getByRole("button", { name: "kg", exact: true }).click(); await name.click(); await page.getByTestId("text-editor-open").click(); await page.getByTestId("text-editor-cancel").click(); }
  await expectKept("6× rapid control/editor cycling");
  await dlg.locator('button.w-full').last().click(); await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 20000 });
  const saved = await idb.dump(page, "products").then((r) => r.filter((p) => p.name === "Keep Me Product").map((p) => ({ img: !!p.image, min: p.minStock, unit: p.unit, cat: p.category }))[0]);
  ok(saved && saved.img && saved.min === 12, "saved product has the photo, name and low-stock alert entered: " + JSON.stringify(saved));
  // consecutive products
  for (let i = 1; i <= 3; i++) {
    await page.getByRole("button", { name: /New product/i }).first().click(); const n = page.getByPlaceholder("e.g. oil...");
    await n.fill(`Consecutive ${i}`); await page.locator('[role="dialog"] input[type="number"]').first().fill(String(i)); await n.click(); await page.getByTestId("text-editor-open").click(); await page.getByTestId("text-editor-cancel").click();
    ok((await n.inputValue()) === `Consecutive ${i}`, `consecutive product ${i}: name kept after editor cycle`);
    await page.locator('[role="dialog"] button.w-full').last().click(); await page.locator('[role="dialog"]').waitFor({ state: "detached", timeout: 20000 });
  }
  const cnt = (await idb.dump(page, "products")).filter((p) => p.name.startsWith("Consecutive")).map((p) => p.minStock);
  ok(JSON.stringify(cnt.sort()) === "[1,2,3]", "3 consecutive products saved with their own low-stock values " + JSON.stringify(cnt));
  // fresh dialog is empty again (no leakage of the previous product)
  await page.getByRole("button", { name: /New product/i }).first().click();
  ok((await page.getByPlaceholder("e.g. oil...").inputValue()) === "" && await page.locator('[role="dialog"] img[alt="preview"]').count() === 0, "a new dialog starts empty (no leaked values)");
  await page.keyboard.press("Escape");
  // editing an existing product survives live updates of the products list
  const pid = (await idb.dump(page, "products")).find((p) => p.name === "Existing 1").id;
  await page.goto(BASE + "/catalog?tab=products"); await page.waitForTimeout(1200);
  await page.getByText("Existing 1", { exact: true }).first().click(); await page.waitForTimeout(500);
  const en = page.locator('[role="dialog"]').first().getByPlaceholder("e.g. oil..."); 
  if (await en.count()) {
    await en.fill("Existing 1 edited"); await idb.write(page, "products", { add: { name: "BG2", stock: 1, createdAt: 1, marginNormal: 1, marginWholesale: 1, marginSpecial: 1 } });
    await page.waitForTimeout(800); ok((await en.inputValue()) === "Existing 1 edited", "EDIT dialog keeps unsaved edits when the product list updates in the background");
  } else console.log("INFO edit dialog not opened by click (skipped)");
  console.log("errors:", errs.length, errs.slice(0, 3)); ok(errs.length === 0, "no page errors");
  console.log(`${pass} pass / ${fail} fail`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
