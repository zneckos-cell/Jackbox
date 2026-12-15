import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { startPreview } from "../src/preview.ts";

test("studio new drawing dialog supports keyboard focus and reduced motion", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(new URL("/studio/en", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  const opener = page.locator("#newDrawing");
  await opener.waitFor({ state: "visible" });
  await opener.focus();
  assert.equal(await opener.evaluate((element) => getComputedStyle(element).outlineStyle), "solid");
  await page.keyboard.press("Enter");
  const dialog = page.locator("#newDrawingDialog");
  await dialog.waitFor({ state: "visible" });
  assert.equal(await page.locator("#cancelNew").evaluate((element) => document.activeElement === element), true);
  await page.keyboard.press("Tab");
  assert.equal(await page.locator("#confirmNew").evaluate((element) => document.activeElement === element), true);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await opener.evaluate((element) => document.activeElement === element), true);
});
