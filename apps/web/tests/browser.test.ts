import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

test("L01 L02 R01 guest preview keyboard flow, language change, narrow layout", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.goto(url);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(await fits());
    await page.getByLabel("Ditt namn").fill("Robin");
    await page.getByRole("button", { name: "English" }).click();
    assert.equal(await page.getByLabel("Your name").inputValue(), "Robin");
    await page.getByLabel("Your name").press("Enter");
    await page.locator('#code[aria-invalid="true"]').waitFor({ timeout: 3000 });
    assert.equal(await page.locator(":focus").getAttribute("id"), "code");
    await page.getByLabel("Room code").fill(roomFixture().code);
    await page.getByLabel("Room code").press("Enter");
    await page.getByText(/That name is taken/).waitFor({ timeout: 3000 });
    await page.getByLabel("Your name").fill("W".repeat(32));
    await page.getByRole("button", { name: "Join as a guest" }).click();
    assert.equal(await page.getByRole("listitem").count(), 4);
    assert.ok(await fits());
    await page.getByRole("button", { name: "Svenska" }).click();
    assert.equal(await page.locator("html").getAttribute("lang"), "sv");
    await page.getByRole("button", { name: "Lämna provrummet" }).click();
    assert.equal(await page.getByLabel("Ditt namn").inputValue(), "W".repeat(32));
    assert.equal(await page.getByLabel("Rumskod").inputValue(), "");
    await page.close();
  }
});
