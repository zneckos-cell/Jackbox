import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { startPreview } from "../src/preview.ts";

type Samples = { frames: number[]; inputs: number[]; inputToFrame: number[] };
type Meter = Samples & { stop(): void };

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, p50: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1], max: sorted.at(-1) };
}

test("studio desktop editor paced input and frame timing", {
  skip: process.env.JACKBOX_STUDIO_PERF === "1" ? false : "Opt-in desktop measurement",
  timeout: 180_000,
}, async () => {
  const { server, url } = await startPreview();
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  try {
    for (const layers of [1, 5, 10]) {
      const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
      try {
        const page = await context.newPage();
        await page.goto(new URL("/studio/en", url).href);
        await page.locator("#workspace").waitFor({ state: "visible" });
        await page.locator("#newDrawing").click();
        await page.locator("#studioWidth").fill("1920");
        await page.locator("#studioHeight").fill("1080");
        await page.locator("#confirmNew").click();
        await page.locator("#newDrawingDialog").waitFor({ state: "hidden" });
        await page.locator("#workspace").waitFor({ state: "visible" });
        await page.locator("#newDrawing").click();
        assert.deepEqual([
          await page.locator("#studioWidth").inputValue(),
          await page.locator("#studioHeight").inputValue(),
        ], ["1920", "1080"]);
        await page.locator("#cancelNew").click();
        await page.locator("#newDrawingDialog").waitFor({ state: "hidden" });
        const canvas = page.locator(".paper canvas");
        await canvas.waitFor({ state: "visible" });
        await page.locator("#modeSwitch").click();
        await page.locator("#addLayer").waitFor({ state: "visible" });
        for (let i = 0; i < layers; i++) {
          if (i > 0) await page.locator("#addLayer").click();
          await canvas.scrollIntoViewIfNeeded();
          const box = await canvas.boundingBox();
          assert.ok(box);
          await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * (0.12 + i * 0.025));
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * (0.12 + i * 0.025), { steps: 8 });
          await page.mouse.up();
        }
        assert.equal(await page.locator("#layerList > li").count(), layers);
        await canvas.scrollIntoViewIfNeeded();
        const box = await canvas.boundingBox();
        assert.ok(box);
        const endpoint = { x: box.x + box.width * 0.82, y: box.y + box.height * 0.72 };
        await canvas.evaluate((element) => {
          const surface = element as HTMLCanvasElement;
          const ctx = surface.getContext("2d");
          if (!ctx) throw Error("canvasContext");
          (window as unknown as { studioBefore: Uint8ClampedArray }).studioBefore =
            ctx.getImageData(0, 0, surface.width, surface.height).data;
        });
        await page.evaluate(() => {
          const canvas = document.querySelector(".paper canvas");
          if (!canvas) throw Error("canvas");
          const samples: Samples = { frames: [], inputs: [], inputToFrame: [] };
          let previousFrame = 0;
          let previousInput = 0;
          let pendingInput = 0;
          let frame = 0;
          const input = (event: Event) => {
            if (!(event instanceof PointerEvent) || !event.buttons) return;
            const now = performance.now();
            if (previousInput) samples.inputs.push(now - previousInput);
            previousInput = now;
            pendingInput = now;
          };
          const tick = (now: number) => {
            if (previousFrame) samples.frames.push(now - previousFrame);
            previousFrame = now;
            if (pendingInput) { samples.inputToFrame.push(Math.max(0, performance.now() - pendingInput)); pendingInput = 0; }
            frame = requestAnimationFrame(tick);
          };
          canvas.addEventListener("pointermove", input, true);
          frame = requestAnimationFrame(tick);
          (window as unknown as { studioMeter: Meter }).studioMeter = { ...samples, stop() {
            cancelAnimationFrame(frame);
            canvas.removeEventListener("pointermove", input, true);
          } };
        });
        await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
        await page.mouse.down();
        const start = performance.now();
        const durationMs = 10500;
        const interval = 1000 / 60;
        let next = 0;
        let dispatched = 0;
        while (performance.now() - start < durationMs) {
          const delay = start + next * interval - performance.now();
          if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
          const elapsed = performance.now() - start;
          if (elapsed >= durationMs) break;
          const t = elapsed / 1000;
          await page.mouse.move(box.x + box.width * (0.5 + 0.35 * Math.sin(t * 2.1)),
            box.y + box.height * (0.5 + 0.35 * Math.sin(t * 3.2)));
          dispatched++;
          next = Math.max(next + 1, Math.floor((performance.now() - start) / interval) + 1);
        }
        await page.mouse.move(endpoint.x, endpoint.y);
        await page.mouse.up();
        const measured = await page.evaluate(async () => {
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const meter = (window as unknown as { studioMeter: Meter }).studioMeter;
          meter.stop();
          return { frames: meter.frames, inputs: meter.inputs, inputToFrame: meter.inputToFrame,
            dpr: devicePixelRatio };
        });
        assert.ok(measured.frames.length > 10 && measured.inputs.length > 10);
        const changedPixels = await canvas.evaluate((element) => {
          const surface = element as HTMLCanvasElement;
          const ctx = surface.getContext("2d");
          if (!ctx) throw Error("canvasContext");
          const before = (window as unknown as { studioBefore: Uint8ClampedArray }).studioBefore;
          const after = ctx.getImageData(0, 0, surface.width, surface.height).data;
          if (before.length !== after.length) throw Error("canvasResized");
          let changed = 0;
          for (let i = 0; i < after.length; i += 4)
            if (before[i] !== after[i] || before[i + 1] !== after[i + 1] ||
              before[i + 2] !== after[i + 2] || before[i + 3] !== after[i + 3]) changed++;
          return changed;
        });
        assert.ok(changedPixels > 100, "the editor canvas must contain a new stroke");
        console.log("studio desktop", JSON.stringify({ browser: browser.version(), platform: process.platform,
          document: [1920, 1080], layers, dpr: measured.dpr, canvasCss: [box.width, box.height],
          durationMs, dispatched, changedPixels, missedIntervals: Math.max(0, next - dispatched),
          frame: stats(measured.frames), inputInterval: stats(measured.inputs), inputToFrame: stats(measured.inputToFrame) }));
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
});
