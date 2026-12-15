import assert from "node:assert/strict";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
declare global {
  interface Window {
    probe: typeof import("./fixture.ts").probe;
  }
}
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 700 },
    deviceScaleFactor: 2,
    hasTouch: true,
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const html = `<!doctype html><style>body{margin:0}canvas{margin:20px;width:960px;height:540px}</style>
 <canvas></canvas><script type="importmap">{"imports":{"@jackbox/types/drawing":"/types/drawing.js","zod":"/zod/index.js"}}</script>
 <script type="module" src="/fixture.js"></script>`;
  const fixture = ts
    .transpileModule(await readFile(new URL("fixture.ts", import.meta.url), "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
    })
    .outputText.replace("../src/index.ts", "/engine/index.js").replace("../src/raster.ts", "/engine/raster.js").replace("../src/filters/uniform-blend.ts", "/engine/filters/uniform-blend.js");
  const roots: Record<string, string> = {
    types: "../../../shared/types/dist/",
    zod: "../../../shared/types/node_modules/zod/",
    engine: "../dist/",
  };
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://canvas.test") return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    if (url.pathname === "/fixture.js")
      return route.fulfill({ contentType: "text/javascript", body: fixture });
    const match = /^\/(engine|types|zod)\/([\w/-]+\.js)$/.exec(url.pathname);
    if (!match?.[1] || !match[2]) return route.abort();
    return route.fulfill({
      contentType: "text/javascript",
      path: fileURLToPath(new URL(roots[match[1]] + match[2], import.meta.url)),
    });
  });
  await page.goto("https://canvas.test");
  assert.deepEqual(errors, []);
  const info = () => page.evaluate(() => window.probe.info());
  const flush = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
  assert.deepEqual((await info()).dims, [1920, 1080]);
  await page.mouse.move(500, 290);
  await page.mouse.down();
  await flush();
  assert.ok((await info()).capture);
  assert.equal((await info()).alpha, 255);
  await page.evaluate(() => window.probe.cancel());
  await page.mouse.up();
  await flush();
  assert.equal((await info()).events.length, 0);
  assert.equal((await info()).alpha, 0);
  await page.mouse.down();
  await page.mouse.move(510, 295);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await flush();
  assert.equal((await info()).events.length, 0);
  assert.equal((await info()).capture, false);
  assert.equal((await info()).alpha, 0);
  await page.mouse.down();
  await page.mouse.move(510, 290);
  await page.evaluate(() => window.probe.lose());
  await page.mouse.move(520, 300);
  await page.mouse.up();
  assert.equal((await info()).events.length, 0);
  await page.mouse.move(500, 290);
  await page.mouse.down();
  await page.mouse.move(1060, 290);
  await page.mouse.up();
  const stroke = (await info()).events[0];
  assert.ok(stroke?.kind === "stroke");
  assert.equal(stroke.payload.points[0]?.x, 0.5);
  assert.equal(stroke.payload.points.at(-1)?.x, 1);
  await page.locator("canvas").evaluate((canvas) => {
    canvas.style.width = "480px";
    canvas.style.height = "270px";
  });
  await flush();
  assert.deepEqual((await info()).dims, [960, 540]);
  assert.ok(((await info()).alpha ?? 0) > 0);
  await page.touchscreen.tap(140, 155);
  const tap = (await info()).events[1];
  assert.ok(tap?.kind === "stroke");
  assert.equal(tap.payload.points[0]?.x, 0.25);
  assert.equal(tap.payload.points[0]?.y, 0.5);
  assert.equal((await info()).meta.width, 1920);
  console.log("Pointer checks passed", browser.version());
  const png = await page.evaluate(() => window.probe.exportPngPixels());
  assert.deepEqual(png.dimensions, [4, 3]);
  assert.deepEqual(png.hiddenPixel, [0, 255, 255, 255]);
  assert.deepEqual(png.previewBeforeExport, "#808080ff");
  assert.deepEqual(png.previewAfterExport, png.previewBeforeExport);
  assert.deepEqual(png.visiblePixel, [0, 0, 255, 255]);
  assert.deepEqual(png.signature, [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.revisionUnchanged, true);
  console.log("PNG export checks passed");
  assert.deepEqual(errors, []);
  const touch = await page.context().newCDPSession(page);
  // D02: move the existing tap at (0.25, 0.5) into the center of the cropped view.
  await page.mouse.move(350, 60);
  await page.mouse.down();
  await page.evaluate(() => window.probe.setViewport({ zoom: 2, x: 0, y: 0.25 }));
  await page.mouse.up();
  await flush();
  assert.equal((await info()).events.length, 2);
  assert.equal((await info()).capture, false);
  assert.ok(((await info()).alpha ?? 0) > 0);
  assert.deepEqual(
    await page.evaluate(() => {
      const { getViewport, clientToDocument } = window.probe;
      getViewport().x = 0.5;
      return [
        getViewport(),
        clientToDocument(260, 155),
        clientToDocument(19, 155),
        clientToDocument(NaN, 155),
      ];
    }),
    [{ zoom: 2, x: 0, y: 0.25 }, { x: 0.25, y: 0.5 }, null, null],
  );
  await assert.rejects(
    page.evaluate(() => window.probe.setViewport({ zoom: Infinity, x: 0, y: 0 })),
    /invalidViewport/,
  );
  await page.evaluate(() => window.probe.setViewport({ zoom: 2, x: 0.5, y: 0.5 }));
  await flush();
  assert.equal((await info()).alpha, 0);
  for (const deviceScaleFactor of [1, 2]) {
    await touch.send("Emulation.setDeviceMetricsOverride", {
      width: 1100,
      height: 700,
      mobile: false,
      deviceScaleFactor,
    });
    // CDP changes the emulated DPR without consistently emitting screen-change events.
    await page.evaluate(() => window.probe.refresh());
    await page.waitForFunction(
      (dpr) => document.querySelector("canvas")?.width === 480 * dpr,
      deviceScaleFactor,
      { timeout: 3000 },
    );
    assert.equal((await info()).meta.width, 1920);
  }
  await page.touchscreen.tap(260, 155);
  await flush();
  const zoomTap = (await info()).events[2];
  assert.ok(zoomTap?.kind === "stroke");
  assert.equal(zoomTap.payload.points[0]?.x, 0.75);
  assert.equal(zoomTap.payload.points[0]?.y, 0.75);
  // 0.75 rounds to document pixel (1439,809), offset (479,269) from the crop origin.
  assert.equal(await page.evaluate(() => window.probe.alphaAt(479, 269)), 255);
  await page.locator("canvas").evaluate((canvas) => {
    canvas.style.width = "960px";
    canvas.style.height = "540px";
  });
  await flush();
  assert.deepEqual(await page.evaluate(() => window.probe.clientToDocument(500, 290)), { x: 0.75, y: 0.75 });
  assert.ok(((await page.evaluate(() => window.probe.alphaAt(958, 538))) ?? 0) > 0);
  assert.deepEqual(
    await page.evaluate(() => {
      window.probe.setViewport({ zoom: 32, x: -1, y: 2 });
      const max = window.probe.getViewport();
      window.probe.setViewport({ zoom: 1, x: 1, y: 1 });
      return [max, window.probe.getViewport()];
    }),
    [
      { zoom: 16, x: 0, y: 15 / 16 },
      { zoom: 1, x: 0, y: 0 },
    ],
  );
  await flush();
  assert.equal((await info()).meta.revision, 3);
  console.log("Viewport checks passed");
  const bufferResults = await page.evaluate(() => window.probe.checkRenderBuffers());
  for (const [index, result] of bufferResults.entries()) {
    assert.equal(result.allocations, index === 0 ? 0 : 2);
    assert.deepEqual(result.first,[18,52,86,255,255,0,0,128]);
    assert.deepEqual(result.previous,result.first);
    assert.deepEqual(result.cleared,[0,0,0,0,0,0,0,0]);
    assert.deepEqual(result.lastA,[1,2,3,255,4,5,6,255]);
    assert.deepEqual(result.lastB,result.lastA);
  }
  console.log("Render buffer checks passed");
  if (process.env.D05_PROFILE === "stages") {
    for (const [index, columns] of [240, 960, 960, 240].entries()) {
      const report = await page.evaluate(
        ([w, patchFirst]) => window.probe.profileArea(10, w, 1080, patchFirst, true),
        [columns, index >= 2] as const,
      );
      console.log("profile", browser.version(), index, columns, JSON.stringify(report));
    }
  }
  if (process.env.D05_PROFILE === "area") {
    for (const [layers, columns, rows] of [
      [10, 240, 1080],
      [10, 360, 1080],
      [10, 480, 1080],
      [10, 960, 1080],
      [10, 1920, 540],
      [2, 960, 1080],
      [2, 1920, 540],
    ] as const) {
      const report = await page.evaluate(([n, w, h]) => window.probe.profileArea(n, w, h), [layers, columns, rows] as const);
      console.log("profile", browser.version(), layers, columns, rows, JSON.stringify(report));
    }
  }
  if (process.env.D05_PROFILE === "colors") {
    for (const [columns, third] of [[32, false], [240, false], [960, false], [240, true], [960, true]] as const) {
      const report = await page.evaluate(([w, many]) => window.probe.profileTwoColors(w, many), [columns, third] as const);
      console.log("profile", browser.version(), columns, third, JSON.stringify(report));
    }
  }
  if (process.env.D05_PROFILE === "input") {
    for (const layerCount of [5, 10] as const) {
      for (const scene of ["penCurve", "brushCurve", "enclosedFill"] as const) {
        const report = await page.evaluate(
          ([kind, count]) => window.probe.profileInputPreview(kind, count),
          [scene, layerCount] as const,
        );
        console.log("profile", browser.version(), scene, layerCount, JSON.stringify(report));
      }
    }
  }
  if (process.env.D05_PROFILE === "continuous") {
    for (const layerCount of [5, 10] as const) {
      for (const colorCount of [1, 2, 4, 8] as const) {
        const report = await page.evaluate(
          ([colors, layers]) => window.probe.profileContinuousInput(colors, layers),
          [colorCount, layerCount] as const,
        );
        console.log("profile", browser.version(), colorCount, layerCount, JSON.stringify(report));
      }
    }
    for (const layerCount of [5, 10] as const) {
      const report = await page.evaluate(
        ([colors, layers]) => window.probe.profileContinuousInput(colors, layers, true),
        [2, layerCount] as const,
      );
      console.log("profile", browser.version(), "lateThirdColor", layerCount, JSON.stringify(report));
    }
  }
  if (process.env.D05_PROFILE === "fill") {
    for (const scene of ["direct", "fill", "area", "overArea", "overHalf", "rows", "overRows"] as const) {
      const report = await page.evaluate((kind) => window.probe.profileFill(kind), scene);
      console.log("profile", browser.version(), scene, JSON.stringify(report));
    }
  }
  for (const count of [1, 5, 10]) {
    for (let run = 1; run <= 3; run++) {
      const render = await page.evaluate(
        ([n, measure, compare]) => window.probe.benchmarkLayers(n, measure, compare),
        [count, run === 1, process.env.D05_BLEND_AB ?? ""] as const,
      );
      if (run === 1) {
        assert.equal(render.opaque?.total.n, 200);
        if (["half", "prefix"].includes(process.env.D05_BLEND_AB ?? "")) assert.ok(render.blendReport);
        if (count === 5) {
          assert.equal(render.mixed?.total.n, 20);
          assert.equal(render.middle?.total.n, 20);
          assert.equal(render.halfOpacity?.total.n, 20);
        }
      }
      console.log("engine layers", count, "run", run, "idle cached / active stroke+commit+render ms", render);
    }
  }
  for (const count of [1, 5, 10]) {
    await page.evaluate((n) => {
      const surface = document.querySelector("canvas");
      if (!surface) throw Error("canvas");
      surface.style.width = "960px";
      surface.style.height = "540px";
      window.probe.prepare(n);
    }, count);
    await flush();
    await page.mouse.move(70, 250);
    await page.mouse.down();
    for (let i = 0; i < 10; i++) await page.mouse.move(70 + i * 5, 250);
    await page.evaluate(() => window.probe.start());
    for (let i = 0; i < 90; i++) await page.mouse.move(120 + i * 9, 250 + Math.sin(i / 9) * 150);
    await page.mouse.up();
    await flush();
    const mouse = await page.evaluate(() => window.probe.stop());
    assert.ok(mouse.input.n >= 60 && mouse.render.n >= 30 && mouse.frame.n >= 30);
    console.log(count, "mouse", mouse);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 70, y: 230 }] });
    await flush();
    await page.evaluate(() => window.probe.start());
    for (let i = 0; i < 60; i++)
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: 80 + i * 14, y: 230 + 120 * Math.cos(i / 8) }],
      });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await flush();
    const touchRun = await page.evaluate(() => window.probe.stop());
    assert.ok(touchRun.input.n >= 30 && touchRun.render.n >= 20 && touchRun.frame.n >= 20);
    console.log(count, "touch", touchRun);
    const resize = await page.evaluate(async () => {
      const surface = document.querySelector("canvas");
      if (!surface) throw Error("canvas");
      window.probe.start();
      for (let i = 0; i < 40; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        surface.style.width = `${960 - 4 * (i % 10)}px`;
        surface.style.height = `${540 - 2.25 * (i % 10)}px`;
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
      return window.probe.stop();
    });
    assert.ok(resize.render.n >= 30);
    console.log(count, "resize", resize);
  }
  if (process.env.D05_PROFILE === "rows") {
    for (const scene of ["diagonal", "apart"] as const) {
      const report = await page.evaluate((kind) => window.probe.profileProduct(kind), scene);
      console.log("profile", browser.version(), scene, JSON.stringify(report));
    }
  }
  if (process.env.D05_PROFILE === "edit")
    console.log("profile", browser.version(), JSON.stringify(await page.evaluate(() => window.probe.profileProduct(true))));
  if (process.env.D05_PROFILE === "product")
    console.log("profile", browser.version(), JSON.stringify(await page.evaluate(() => window.probe.profileProduct())));
  if (process.env.D05_PROFILE === "solid")
    console.log("profile", browser.version(), JSON.stringify(await page.evaluate(() => window.probe.profileSolid())));
  if (process.env.D05_PROFILE === "middle")
    console.log("profile", browser.version(), JSON.stringify(await page.evaluate(() => window.probe.profileFullRender(false, true))));
  if (process.env.D05_PROFILE === "top")
    console.log("profile", browser.version(), JSON.stringify(await page.evaluate(() => window.probe.profileFullRender(true))));
  if (process.env.D05_PROFILE === "1")
    console.log("profile", browser.version(), JSON.stringify(await page.evaluate(() => window.probe.profileFullRender())));
  if (process.env.D05_DESKTOP === "1") {
    // Pace real pointer events against a monotonic clock. Missed intervals are counted.
    for (const count of [1, 5, 10] as const) {
      await page.evaluate((n) => window.probe.prepareDesktop(n), count);
      await flush();
      await page.mouse.move(100, 270);
      await page.mouse.down();
      await page.evaluate(() => window.probe.start());
      const start = performance.now();
      const duration = 10500;
      const interval = 1000 / 60;
      let next = 0;
      let dispatched = 0;
      while (performance.now() - start < duration) {
        const delay = start + next * interval - performance.now();
        if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
        const elapsed = performance.now() - start;
        if (elapsed >= duration) break;
        const t = elapsed / 1000;
        await page.mouse.move(500 + 380 * Math.sin(t * 2.1), 280 + 220 * Math.sin(t * 3.2));
        dispatched++;
        next = Math.max(next + 1, Math.floor((performance.now() - start) / interval) + 1);
      }
      await page.mouse.move(800, 280);
      await page.mouse.up();
      await flush();
      const elapsedMs = performance.now() - start;
      const timing = await page.evaluate(() => window.probe.stop());
      const frame = await page.evaluate((n) => window.probe.verifyDesktop(n), count);
      assert.deepEqual([frame.width, frame.height], [1920, 1080]);
      assert.ok(frame.commits > 0 && dispatched > 50);
      assert.ok(timing.input.n > 50 && timing.render.n > 10 && timing.frame.n > 10);
      console.log("desktop", JSON.stringify({ browser: browser.version(), platform: process.platform,
        document: [1920, 1080], layers: count, deviceScaleFactor: 2, cssSize: [960, 540],
        targetHz: 60, durationMs: duration, elapsedMs, dispatched, missedIntervals: Math.max(0, next - dispatched),
        timing, frame }));
    }
    await page.evaluate(() => window.probe.disposeDesktop());
  }
  await page.evaluate(() => window.probe.dispose());
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
