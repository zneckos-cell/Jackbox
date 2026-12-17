import assert from "node:assert/strict";
import test from "node:test";
import { chromium, type Page } from "playwright-core";
import { startPreview } from "../src/preview.ts";

test("Paint workspace draws, edits a selection and manages layers", { timeout: 120_000 }, async () => {
  const { server, url } = await startPreview();
  try {
    const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(new URL("/studio/en", url).href);
      await page.locator("#workspace").waitFor({ state: "visible" });
      assert.equal(await page.locator("#saveProject").textContent(), "Save");
      const settings = page.locator("#layerList .layer-options").first();
      const rename = page.locator("#layerList .layer-rename").first();
      assert.equal(await rename.isVisible(), false);
      await settings.click();
      assert.equal(await rename.isVisible(), true);
      await settings.click();
      const visibility = page.locator("#layerList .layer-visibility input").first();
      await visibility.uncheck();
      assert.equal(await visibility.isChecked(), false);
      await visibility.check();
      assert.equal(await page.locator('[data-paint-tool="pen"]').getAttribute("title"), "Pen (P)");
      await page.locator(".paper canvas").focus();
      await page.keyboard.press("m");
      assert.equal(await page.locator('[data-paint-tool="selection"]').getAttribute("aria-pressed"), "true");
      await page.keyboard.press("z");
      await page.keyboard.press("F7");
      assert.equal(await page.locator("#paintLayerDock").isVisible(), false);
      await page.keyboard.press("F7");
      await page.keyboard.press("p");
      assert.equal(await page.locator('[data-paint-tool="pen"]').getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("[data-paint-color]").count(), 8);
      for (const swatch of await page.locator("[data-paint-color]").all()) {
        const hex = (await swatch.getAttribute("data-paint-color"))?.slice(1, 7);
        assert.ok(hex);
        const expected = `rgb(${Number.parseInt(hex.slice(0, 2), 16)}, ${Number.parseInt(hex.slice(2, 4), 16)}, ${Number.parseInt(hex.slice(4, 6), 16)})`;
        assert.equal(await swatch.evaluate((node) => getComputedStyle(node).backgroundColor), expected);
        await swatch.click();
        assert.equal(await swatch.getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator("#color").inputValue(), `#${hex}`);
      }
      await page.locator('[data-paint-color="#e53935ff"]').click();
      assert.equal(await page.locator("#color").inputValue(), "#e53935");
      await page.locator("#paintCustomColor").fill("#1689ab");
      assert.equal(await page.locator("#color").inputValue(), "#1689ab");
      assert.equal(await page.locator(".custom-swatch-selected").evaluate((node) => getComputedStyle(node).backgroundColor), "rgb(22, 137, 171)");
      await page.locator("#paintZoom").click();
      assert.equal(await page.locator("#zoom").evaluate((node) => node === document.activeElement), true);
      await page.locator('[data-paint-tool="pen"]').click();
      assert.equal(await page.locator("#paintBrushControls").isVisible(), true);
      await page.locator("#paintSize").fill("24");
      assert.equal(await page.locator("#size").inputValue(), "24");
      await page.locator("#paintOpacity").fill("60");
      assert.equal(await page.locator("#colorAlpha").inputValue(), "60");

      const canvas = page.locator(".paper canvas");
      await canvas.scrollIntoViewIfNeeded();
      const bounds = await canvas.boundingBox();
      assert.ok(bounds && bounds.width > 200 && bounds.height > 100);
      const x = bounds.x + bounds.width * .25;
      const y = bounds.y + bounds.height * .35;
      async function drag(fromX: number, fromY: number, toX: number, toY: number) {
        await page.mouse.move(fromX, fromY);
        await page.mouse.down();
        await page.mouse.move(toX, toY, { steps: 8 });
        await page.mouse.up();
      }
      async function pixelHash(current: Page) {
        await current.evaluate(() => new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        return current.locator(".paper canvas").evaluate((node) => {
          const canvas = node as HTMLCanvasElement;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw Error("missingContext");
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let hash = 2166136261;
          for (const byte of pixels) hash = Math.imul(hash ^ byte, 16777619);
          return hash >>> 0;
        });
      }
      const blank = await pixelHash(page);
      await drag(x, y, x + bounds.width * .12, y + bounds.height * .08);
      const drawn = await pixelHash(page);
      assert.notEqual(drawn, blank);
      await page.locator('[data-paint-tool="text"]').click();
      await page.locator('[data-paint-tool="selection"]').click();
      await canvas.scrollIntoViewIfNeeded();
      const selectedBounds = await canvas.boundingBox();
      assert.ok(selectedBounds);
      const sx = selectedBounds.x + selectedBounds.width * .22;
      const sy = selectedBounds.y + selectedBounds.height * .30;
      await drag(sx, sy, sx + selectedBounds.width * .19, sy + selectedBounds.height * .17);
      assert.equal(await page.locator("#selectionApply").isEnabled(), true);
      await page.locator("#selectionDegrees").fill("90");
      await page.locator("#selectionCopy").click();
      await page.locator("#selectionPaste").click();
      assert.equal(await page.locator("#layerList li").count(), 2);
      await page.locator("#paintLayers").click();
      assert.equal(await page.locator("#paintLayerDock").isVisible(), false);
      await page.locator("#paintLayers").click();
      assert.equal(await page.locator("#paintLayerDock").isVisible(), true);
      assert.equal(await page.locator("#paintLayerDock .layer-opacity input").count(), 2);
      await page.locator("#undo").click();
      assert.equal(await page.locator("#layerList li").count(), 1);
      const beforeDelete = await pixelHash(page);
      await canvas.scrollIntoViewIfNeeded();
      const next = await canvas.boundingBox();
      assert.ok(next);
      await drag(next.x + next.width * .22, next.y + next.height * .30,
        next.x + next.width * .44, next.y + next.height * .50);
      await page.keyboard.press("Delete");
      assert.notEqual(await pixelHash(page), beforeDelete);
      await page.locator("#undo").click();
      assert.equal(await pixelHash(page), beforeDelete);
      await canvas.scrollIntoViewIfNeeded();
      const again = await canvas.boundingBox();
      assert.ok(again);
      const ax = again.x + again.width * .22, ay = again.y + again.height * .30;
      const bx = again.x + again.width * .44, by = again.y + again.height * .50;
      await drag(ax, ay, bx, by);
      await page.mouse.move((ax + bx) / 2, (ay + by) / 2);
      await page.mouse.down();
      await page.mouse.move((ax + bx) / 2 + again.width * .15, (ay + by) / 2 + again.height * .15, { steps: 4 });
      assert.notEqual(await pixelHash(page), beforeDelete, "pixels follow the pointer during a move");
      await page.mouse.up();
      const moved = await pixelHash(page);
      assert.notEqual(moved, beforeDelete);
      assert.equal(await page.locator("#selectionDelete").isEnabled(), true, "selection remains after moving");
      assert.equal(await canvas.evaluate((node) => node === document.activeElement), true, `canvas retains keyboard focus: ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 250))}`);
      await page.keyboard.press("Delete");
      const deleted = await pixelHash(page);
      assert.notEqual(deleted, moved);
      await page.locator("#undo").click();
      assert.equal(await pixelHash(page), moved);
      await canvas.scrollIntoViewIfNeeded();
      const afterUndo = await canvas.boundingBox();
      assert.ok(afterUndo);
      const dx = afterUndo.x - again.x, dy = afterUndo.y - again.y;
      await drag(ax + dx, ay + dy, bx + dx, by + dy);
      await page.keyboard.press("Delete");
      assert.notEqual(await pixelHash(page), moved);
      assert.equal(await page.locator("#selectionDelete").isEnabled(), false);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  } finally { server.close(); }
});

test("Studio color popup preserves paper position and desktop viewport height", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => { server.close(); });
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 965 } });
  await page.goto(new URL("/studio/sv", url).href);
  await page.locator("#addLayer").click();
  const paper = page.locator(".paper");
  const before = await paper.boundingBox();
  await page.locator("#colorDetailsLabel").click();
  assert.deepEqual(await paper.boundingBox(), before);
  await page.locator("#colorAlpha").fill("55");
  await page.locator("#colorDone").click();
  assert.equal(await page.locator("#paintOpacity").inputValue(), "55");
  await page.locator("#viewHelp").click();
  assert.ok(await page.locator("#viewTips").isVisible());
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), 0);
});

test("Studio quick filters commit once, undo and respect hidden layers", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => { server.close(); });
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(new URL("/studio/sv", url).href);
  const menu = page.locator("#quickFilters > summary");
  await menu.waitFor();
  assert.equal(await page.locator("#panelPreferences").isVisible(), false);
  assert.equal(await page.locator(".studio-quick #exportPng").isVisible(), true);
  await page.locator(".studio-quick #openReadonly").click();
  await page.locator("#closeReadonly").click();
  await menu.click();
  await page.locator("#filterOptions summary").click();
  assert.ok(await page.locator("#filterIntensity").isVisible());
  await page.locator("#filterOptions summary").click();
  await menu.click();
  const invert = page.locator('[data-preset="invert"]');
  await page.locator("#showLayers").uncheck();
  assert.equal(await page.locator("#paintLayerDock").isVisible(), false);
  await page.locator("#paintLayers").click();
  assert.ok(await page.locator("#showLayers").isChecked());
  const canvas = page.locator(".paper canvas");
  await canvas.click();
  const pixel = () => canvas.evaluate(async (node: HTMLCanvasElement) => {
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return Array.from(node.getContext("2d")?.getImageData(Math.floor(node.width / 2), Math.floor(node.height / 2), 1, 1).data ?? []);
  });
  const before = await pixel();
  await menu.click();
  assert.equal(await page.locator("#quickChoices button").count(), await page.locator("#filterPreset option").count());
  await invert.click();
  assert.equal(await invert.isVisible(), false);
  assert.notDeepEqual(await pixel(), before);
  await page.locator("#undo").click();
  assert.deepEqual(await pixel(), before);
  await page.locator("#layerList .layer-visibility input").uncheck();
  await menu.click();
  assert.ok(await invert.isDisabled());
  await page.keyboard.press("Escape");
  assert.equal(await invert.isVisible(), false);
  await page.locator("#language").click();
  assert.equal(await menu.textContent(), "Show filters");
});
