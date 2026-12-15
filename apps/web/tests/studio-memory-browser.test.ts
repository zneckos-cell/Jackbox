import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { startPreview } from "../src/preview.ts";

// CDP JavaScript heap measurements exclude much of the canvas, GPU and browser process memory.
test("studio sustains three minutes of drawing and supports undo", {
  skip: process.env.JACKBOX_STUDIO_MEMORY === "1" ? false : "Opt-in three-minute desktop measurement",
  timeout: 260_000,
}, async (t) => {
  const { server, url } = await startPreview();
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage();
      await page.goto(new URL("/studio/en", url).href);
      await page.locator("#workspace").waitFor({ state: "visible" });
      await page.locator("#newDrawing").click();
      assert.deepEqual([await page.locator("#studioWidth").inputValue(), await page.locator("#studioHeight").inputValue()],
        ["1920", "1080"]);
      await page.locator("#cancelNew").click();
      const canvas = page.locator(".paper canvas");
      await canvas.scrollIntoViewIfNeeded();
      const box = await canvas.boundingBox();
      assert.ok(box);
      const cdp = await context.newCDPSession(page);
      async function settle() {
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      }
      async function checksum() {
        return canvas.evaluate((element) => {
          const surface = element as HTMLCanvasElement;
          const ctx = surface.getContext("2d");
          if (!ctx) throw Error("canvasContext");
          const pixels = ctx.getImageData(0, 0, surface.width, surface.height).data;
          let hash = 2166136261;
          for (const byte of pixels) hash = Math.imul(hash ^ byte, 16777619);
          return hash >>> 0;
        });
      }
      async function mouse(type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, y: number) {
        await cdp.send("Input.dispatchMouseEvent", { type, x, y,
          button: type === "mouseMoved" ? "none" : "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          ...(type === "mouseMoved" ? {} : { clickCount: 1 }) });
      }
      const samples: { elapsedMs: number; usedSize: number; totalSize: number }[] = [];
      async function heap(elapsedMs: number) {
        const usage = await cdp.send("Runtime.getHeapUsage") as { usedSize: number; totalSize: number };
        assert.ok(usage.usedSize > 0 && usage.totalSize >= usage.usedSize);
        samples.push({ elapsedMs, usedSize: usage.usedSize, totalSize: usage.totalSize });
      }
      await settle();
      await cdp.send("HeapProfiler.collectGarbage");
      await heap(0);
      const durationMs = 180_000;
      const start = performance.now();
      let next = 0;
      let nextHeap = 15_000;
      let stroke = -1;
      let down = false;
      let dispatched = 0;
      let lastX = 0;
      let lastY = 0;
      while (performance.now() - start < durationMs) {
        const delay = start + next * (1000 / 60) - performance.now();
        if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
        const elapsed = performance.now() - start;
        if (elapsed >= durationMs) break;
        if (elapsed >= nextHeap) { await heap(elapsed); nextHeap += 15_000; }
        const currentStroke = Math.floor(elapsed / 2000);
        const t = elapsed / 1000;
        const x = box.x + box.width * (0.5 + 0.35 * Math.sin(t * 2.1));
        const y = box.y + box.height * (0.5 + 0.35 * Math.sin(t * 3.2));
        if (currentStroke !== stroke) {
          if (down) await mouse("mouseReleased", lastX, lastY);
          await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons: 0 });
          await mouse("mousePressed", x, y);
          stroke = currentStroke;
          down = true;
        } else {
          await mouse("mouseMoved", x, y);
          dispatched++;
        }
        lastX = x;
        lastY = y;
        next = Math.max(next + 1, Math.floor((performance.now() - start) / (1000 / 60)) + 1);
      }
      if (down) await mouse("mouseReleased", lastX, lastY);
      await settle();
      await heap(performance.now() - start);
      await cdp.send("HeapProfiler.collectGarbage");
      await heap(performance.now() - start);
      assert.ok(dispatched > 100 && samples.length >= 12);
      const before = await checksum();
      const x = box.x + box.width * 0.85;
      const y = box.y + box.height * 0.9;
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons: 0 });
      await mouse("mousePressed", x, y);
      await mouse("mouseMoved", x - 30, y);
      await mouse("mouseReleased", x - 30, y);
      await settle();
      const after = await checksum();
      assert.notEqual(after, before, "final stroke must change canvas pixels");
      await page.locator("#undo").click();
      await settle();
      assert.equal(await checksum(), before, "undo must restore the previous canvas");
      console.log("studio memory", JSON.stringify({ browser: browser.version(), platform: process.platform,
        document: [1920, 1080], durationMs, dispatched, missedIntervals: Math.max(0, next - dispatched),
        heap: samples, limitation: "JS heap excludes canvas, GPU and other process memory" }));
      await cdp.detach();
    } finally { await context.close(); }
  } finally { await browser.close(); }
});
