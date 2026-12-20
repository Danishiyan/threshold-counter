import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.on("pageerror", (e) => console.log(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await page.goto(process.env.APP_URL || "http://127.0.0.1:8712/");
  const file = page.locator("#file");
  await file.setInputFiles({
    name: "empty.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.alloc(0),
  });
  assert.match(await page.innerText("#error"), /non-empty/);
  for (const path of process.argv.slice(2)) {
    await file.setInputFiles(path);
    await page.waitForSelector("#run:enabled", { timeout: 10000 });
    assert.equal(await page.innerText("#inside"), "0");
    await page.click("#run");
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent.startsWith("Complete") ||
        document.querySelector("#error").textContent.length,
      null,
      { timeout: 300000 },
    );
    console.log(
      path,
      await page.innerText("#status"),
      await page.innerText("#error"),
      await page.innerText("#total"),
    );
    assert.equal(await page.innerText("#error"), "");
    const original = await page.innerText("#total");
    await page.click("#flip");
    const flipped = await page.innerText("#total");
    const counts = (s) => s.match(/\d+/g);
    assert.deepEqual(counts(original), counts(flipped).reverse());
    await page.click("#flip");
    await page.click("#play");
    await page.waitForTimeout(1100);
    await page.click("#play");
    const gate = process.env.GATES
      ? JSON.parse(process.env.GATES)[process.argv.slice(2).indexOf(path)]
      : null;
    if (gate) {
      for (const [i, v] of gate.entries()) {
        const field = page.locator(".coords input").nth(i);
        await field.fill(String(v));
        await field.press("Tab");
      }
      console.log(
        "Custom line",
        gate,
        await page.innerText("#total"),
        await page.innerText("#log"),
      );
    }
    if (await page.locator("#log button").count()) {
      await page.locator("#log button").last().click();
      await page.waitForTimeout(300);
      assert.deepEqual(
        [await page.innerText("#inside"), await page.innerText("#outside")],
        counts(await page.innerText("#total")),
      );
    }
    const download = page.waitForEvent("download");
    await page.click("#csv");
    assert.equal((await download).suggestedFilename(), "crossings.csv");
    if (!process.env.APP_URL) {
      await page.screenshot({ path: path + ".png" });
    }
  }
} finally {
  await browser.close();
}
