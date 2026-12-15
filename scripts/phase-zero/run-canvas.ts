import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const channel = process.platform === "win32" ? "msedge" : "chrome";
const browser = await chromium.launch({ channel, headless: true });
try {
  const page = await browser.newPage({ offline: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("./renderer-spike.html", import.meta.url).href);
  assert.deepEqual(errors, []);
  const report = JSON.parse(await page.locator("#result").innerText());
  console.log(channel, browser.version(), report);
  assert.equal(report.ok, true);
  assert.equal(report.runs.length, 3);
  for (const [index, run] of report.runs.entries()) {
    assert.equal(run.layerCount, [1, 5, 10][index]);
    assert.equal(run.steps, 100);
    assert.equal(run.historyBytes, 3_276_800);
  }
} finally {
  await browser.close();
}
