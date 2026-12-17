import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { chromium, type Locator, type Page } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

// Legacy controls remain the editor binding inputs behind the workspace toolbar.
function editorControl(locator: Locator): Locator {
  return new Proxy(locator, {
    get(target, property) {
      if (property === "selectOption") return async (value: string | { label: string }) => {
        await target.evaluate((node: HTMLSelectElement, value) => {
          const option = Array.from(node.options).find((option) =>
            typeof value === "string" ? option.value === value : option.label === value.label);
          if (!option) throw Error("missingOption");
          node.value = option.value;
          node.dispatchEvent(new Event("input", { bubbles: true }));
          node.dispatchEvent(new Event("change", { bubbles: true }));
        }, value);
      };
      if (property === "fill") return async (value: string) => {
        await target.evaluate((node: HTMLInputElement, value) => {
          node.value = value;
          node.dispatchEvent(new Event("input", { bubbles: true }));
          node.dispatchEvent(new Event("change", { bubbles: true }));
        }, value);
      };
      const member = Reflect.get(target, property);
      return typeof member === "function" ? member.bind(target) : member;
    },
  });
}

async function openAdvanced(page: Page, locale: "sv" | "en" = "sv") {
  const button = page.locator("#modeSwitch");
  const advanced = locale === "sv" ? "Avancerat läge" : "Advanced mode";
  const simple = locale === "sv" ? "Enkelt läge" : "Simple mode";
  if (await button.innerText() === advanced) await button.click();
  await page.getByRole("button", { name: simple, exact: true }).waitFor();
}

test("D08 conflicting drawing tabs preserve the saved journal and allow PNG export", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  for (const page of [first, second]) {
    await page.goto(new URL("/draw/sv", url).href);
    await page.locator('#notice[data-state="notice"]').waitFor();
  }
  await first.locator(".paper canvas").click();
  await first.locator('#notice[data-state="saved"]').waitFor();
  await second.locator(".paper canvas").click();
  await second.locator('#notice[data-state="saveConflict"]').waitFor();
  assert.match(await second.locator("#notice").innerText(), /Exportera din bild som PNG/);
  assert.equal(await second.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true);
  const download = second.waitForEvent("download");
  await second.locator("#exportPng").click();
  assert.match((await download).suggestedFilename(), /\.png$/);
  await first.reload();
  await first.locator('#notice[data-state="restored"]').waitFor();
});

test("D01 brush cursor follows size zoom and tool selection", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  const canvas = page.locator(".paper canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const cursor = page.locator(".brush-cursor");
  await cursor.waitFor({ state: "visible" });
  const initial = await cursor.boundingBox();
  assert.ok(initial);
  await page.locator("#size").evaluate((node: HTMLInputElement) => {
    node.value = "40";
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const larger = await cursor.boundingBox();
  assert.ok(larger && larger.width > initial.width);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await page.waitForFunction((width) => (document.querySelector(".brush-cursor")?.getBoundingClientRect().width ?? 0) > width, larger.width);
  await editorControl(page.locator("#tool")).selectOption("fill");
  await cursor.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), "0");
});

test("D02 two touches zoom without committing the interrupted stroke", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  const canvas = page.locator(".paper canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  const y = Math.round(box.y + box.height * 0.5);
  const a = { id: 1, x: Math.round(box.x + box.width * 0.4), y };
  const b = { id: 2, x: Math.round(box.x + box.width * 0.6), y };
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: typeof a[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", [a]);
  await touch("touchStart", [a, b]);
  await touch("touchMove", [{ ...a, x: a.x - 20 }, { ...b, x: b.x + 20 }]);
  await touch("touchEnd", []);
  assert.ok(Number(await page.locator("#zoom").inputValue()) > 100);
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), "0");
  await touch("touchStart", [a]);
  await touch("touchEnd", []);
  await page.waitForFunction(() => document.querySelector<HTMLElement>("#notice")?.dataset.revision === "1");
});

test("D02 touch layout keeps controls usable in portrait and landscape", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ hasTouch: true, isMobile: true });
  const page = await context.newPage();
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await page.goto(new URL("/studio/sv", url).href);
    await page.locator("#quickFilters").waitFor();
    const layout = await page.evaluate(() => {
      const height = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0;
      return {
        coarse: matchMedia("(pointer: coarse)").matches,
        width: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        filters: height("#quickFilters summary"),
        add: height("#addLayer"),
        layerListOverflow: getComputedStyle(document.querySelector("#layerList") as Element).overflowY,
      };
    });
    assert.equal(layout.coarse, true);
    assert.equal(layout.width, layout.viewport);
    assert.ok(layout.filters >= 44 && layout.add >= 44);
    assert.equal(layout.layerListOverflow, "visible");
  }
});

test("D07 studio and local game hosts reuse the editor and export PNG", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  let root = process.cwd();
  while (!existsSync(resolve(root, "games/draw-and-vote/package.json"))) {
    const parent = dirname(root);
    if (parent === root) throw Error("workspaceRootNotFound");
    root = parent;
  }
  for (const [name, packageName] of [["draw-and-vote", "@jackbox/draw-and-vote"]] as const) {
    const require = createRequire(resolve(root, "games", name, "package.json"));
    const path = require.resolve(packageName);
    await page.route(`**/__test/${name}.js`, (route) => route.fulfill({ path, contentType: "text/javascript" }));
  }
  await page.goto(new URL("/draw/sv", url).href);
  const result = await page.evaluate(async () => {
    // @ts-expect-error Browser test module URL.
    const studioHost = await import("/studio/index.js") as typeof import("../../../games/drawing-studio/src/index.ts");
    // @ts-expect-error Browser test module URL.
    const gameHost = await import("/__test/draw-and-vote.js") as typeof import("../../../games/draw-and-vote/src/drawing-round.ts");
    // @ts-expect-error Browser module URL.
    const { bindPenCanvas } = await import("/engine/index.js") as typeof import("../../../modules/drawing-engine/src/index.ts");
    const studio = studioHost.createStudioDocument({ width: 32, height: 18, layerName: "Lager 1" });
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:static;width:320px;height:180px";
    const undo = document.createElement("button");
    const redo = document.createElement("button");
    const host = document.createElement("div");
    host.append(canvas, undo, redo);
    document.body.append(host);
    const history = { undoButton: undo, redoButton: redo, undo: () => { studio.engine.undo(); }, redo: () => { studio.engine.redo(); } };
    const journal: Parameters<typeof studio.engine.applyOperation>[0][] = [];
    const onOperation = (operation: Parameters<typeof studio.engine.applyOperation>[0]) => { journal.push(operation); };
    const session = studioHost.bindStudioEditor(canvas, studio, { surface: { history }, document: { onOperation } });
    const layerId = studio.engine.getActiveLayer();
    studio.engine.setTool({ tool: "pen", layerId, color: "#ff0000ff", sizePx: 3 });
    const point = { x: 0.5, y: 0.5, pressure: 1 };
    studio.engine.input({ kind: "down", pointerId: 1, point });
    studio.engine.input({ kind: "up", pointerId: 1, point });
    const canUndo = !undo.disabled;
    session.destroy();
    const png = await studio.exportPNG();
    const round = gameHost.startLocalDrawingRound({
      engine: studio.engine,
      session: {
        document: { journal, onOperation },
        surface: { createView: () => bindPenCanvas(canvas, studio.engine), history },
      },
    });
    const revision = studio.engine.getDocumentMeta().revision;
    const bytes = await round.finish();
    undo.click();
    const unchanged = studio.engine.getDocumentMeta().revision === revision;
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const result = {
      canUndo, png: png.ok, signature: [...bytes.slice(0, 8)],
      width: header.getUint32(16), height: header.getUint32(20), unchanged, state: round.getState(),
    };
    round.destroy();
    host.remove();
    return result;
  });
  assert.deepEqual(result, {
    canUndo: true, png: true, signature: [137, 80, 78, 71, 13, 10, 26, 10],
    width: 32, height: 18, unchanged: true, state: "closed",
  });
});

test("D03 standalone editor session remounts against the same document", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/draw/sv", url).href);
  const result = await page.evaluate(async () => {
    // @ts-expect-error Browser module URL.
    const { createPenDocument, bindPenCanvas } = await import("/engine/index.js") as typeof import("../../../modules/drawing-engine/src/index.ts");
    // @ts-expect-error Browser module URL.
    const { bindEditorSession } = await import("/drawing-ui/session.js") as typeof import("../../../modules/drawing-ui/src/editor-session.ts");
    const layerId = crypto.randomUUID();
    const initial = {
      drawingId: crypto.randomUUID(), width: 64, height: 36, formatVersion: 1,
      engineVersion: "0.2.0", revision: 0, background: "#ffffffff", committedFilters: [],
      orderedLayers: [{ id: layerId, name: "Layer", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
    } as unknown as Parameters<typeof createPenDocument>[0];
    const engine = createPenDocument(initial);
    const host = document.createElement("div");
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:static;width:320px;height:180px";
    const undo = document.createElement("button");
    const redo = document.createElement("button");
    host.append(canvas, undo, redo);
    document.body.append(host);
    const journal: Parameters<typeof engine.applyOperation>[0][] = [];
    let refresh = () => {};
    const mount = () => bindEditorSession({
      document: { port: engine, journal, onOperation: (operation) => { journal.push(operation); } },
      surface: {
        createView: () => bindPenCanvas(canvas, engine),
        history: { undoButton: undo, redoButton: redo, undo: () => { engine.undo(); refresh(); }, redo: () => { engine.redo(); refresh(); } },
      },
    });
    const first = mount();
    refresh = first.surface.refresh;
    const layer = initial.orderedLayers[0];
    if (!layer) throw Error("missingLayer");
    engine.setTool({ tool: "pen", layerId: layer.id, color: "#ff0000ff", sizePx: 5 });
    const point = { x: 0.5, y: 0.5, pressure: 1 };
    engine.input({ kind: "down", pointerId: 1, point });
    engine.input({ kind: "up", pointerId: 1, point });
    const drawn = !undo.disabled;
    undo.click();
    const undone = undo.disabled && !redo.disabled;
    redo.click();
    first.destroy();
    const second = mount();
    refresh = second.surface.refresh;
    const restored = !undo.disabled;
    const before = journal.length;
    undo.click();
    const singleListener = journal.length === before + 1;
    second.destroy();
    host.remove();
    return { drawn, undone, restored, singleListener };
  });
  assert.deepEqual(result, { drawn: true, undone: true, restored: true, singleListener: true });
});

test("D04 independent layer panels keep radio groups and descriptions separate", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  const result = await page.evaluate(async () => {
    // @ts-expect-error The browser resolves this allowlisted module URL.
    const { renderLayerPanel } = await import("/drawing-ui/layer-panel.js") as typeof import("../../../modules/drawing-ui/src/layer-panel.ts");
    const labels = new Proxy({}, { get: (_, key) => String(key) }) as import("../../../modules/drawing-ui/src/layer-panel.ts").LayerPanelLabels;
    const panels = [0, 1].map(() => {
      const list = document.createElement("ul");
      document.body.append(list);
      return list;
    });
    for (const list of panels) renderLayerPanel({
      layers: [{ id: "one", name: "One", visible: true, locked: false, opacity: 1 }],
      activeLayerId: "one", labels, list,
      addLayer: document.createElement("button"), limitHint: document.createElement("span"),
      status: document.createElement("span"), displayName: (name) => name,
      onSelect() {}, onVisibility() {}, onAction() {},
    });
    const radios = panels.map((list) => list.querySelector<HTMLInputElement>('input[type="radio"]'));
    return {
      checked: radios.every((radio) => radio?.checked),
      distinctNames: radios[0]?.name !== radios[1]?.name,
      distinctDescriptions: radios[0]?.getAttribute("aria-describedby") !== radios[1]?.getAttribute("aria-describedby"),
    };
  });
  assert.deepEqual(result, { checked: true, distinctNames: true, distinctDescriptions: true });
});

test("D01 color palette, HEX opacity and eyedropper share the drawing color", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const module = page.waitForResponse((response) => new URL(response.url()).pathname === "/drawing-ui/editor-controls.js");
  await page.goto(new URL("/draw/sv", url).href);
  assert.equal((await module).status(), 200);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await editorControl(page.locator("#palette")).selectOption("#e53935ff");
  await page.locator("#colorDetailsLabel").click();
  const hex = page.locator("#colorHex");
  assert.equal(await hex.inputValue(), "#e53935ff");
  await hex.fill("invalid");
  await hex.press("Tab");
  assert.equal(await hex.getAttribute("aria-invalid"), "true");
  await hex.fill("#ff000080");
  await hex.press("Tab");
  assert.equal(await page.locator('output[for="colorAlpha"]').innerText(), "50%");
  assert.equal(await editorControl(page.locator("#color")).inputValue(), "#ff0000");
  await page.locator("#colorDone").click();
  await editorControl(page.locator("#tool")).selectOption("fill");
  await page.locator(".paper canvas").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  const pixel = await page.locator(".paper canvas").evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext("2d")?.getImageData(Math.round(canvas.width / 2), Math.round(canvas.height / 2), 1, 1).data;
    return [...(data ?? [])];
  });
  assert.equal(pixel[0], 255);
  assert.ok((pixel[1] ?? 0) > 0 && (pixel[1] ?? 255) < 255);
  await editorControl(page.locator("#tool")).selectOption("picker");
  await page.locator(".paper canvas").click();
  assert.equal(await editorControl(page.locator("#tool")).inputValue(), "fill");
  const picked = `#${pixel.slice(0, 3).map((value) => value.toString(16).padStart(2, "0")).join("")}ff`;
  assert.equal(await hex.inputValue(), picked);
  await page.locator("#language").click();
  assert.equal(await page.locator("#paletteLabel").innerText(), "Quick palette");
  assert.deepEqual(errors, []);
});

test("D01 RGB controls preserve opacity and synchronize with HEX and palette", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#colorDetailsLabel").click();
  const hex = page.locator("#colorHex");
  const red = page.locator("#colorRed");
  await hex.fill("#12345680");
  await hex.press("Tab");
  assert.equal(await red.inputValue(), "18");
  assert.equal(await page.locator("#colorGreen").inputValue(), "52");
  assert.equal(await page.locator("#colorBlue").inputValue(), "86");
  await red.fill("200");
  await red.press("Tab");
  assert.equal(await hex.inputValue(), "#c8345680");
  assert.equal(await page.locator('output[for="colorAlpha"]').innerText(), "50%");
  await red.fill("999");
  await red.press("Tab");
  assert.equal(await red.getAttribute("aria-invalid"), "true");
  assert.equal(await hex.inputValue(), "#c8345680");
  await editorControl(page.locator("#palette")).selectOption("#e53935ff");
  assert.equal(await red.inputValue(), "229");
  assert.equal(await red.getAttribute("aria-invalid"), null);
  assert.equal(await hex.inputValue(), "#e53935ff");
  assert.deepEqual(errors, []);
});

test("D02 readonly preview displays the drawing and cannot edit its history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const module = page.waitForResponse((response) => new URL(response.url()).pathname === "/drawing-ui/readonly.js");
  await page.goto(new URL("/draw/sv", url).href);
  assert.equal((await module).status(), 200);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("fill");
  await page.locator(".paper canvas").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  const revision = await page.locator("#notice").getAttribute("data-revision");
  await page.getByRole("button", { name: "Visa skrivskyddad förhandsvisning" }).click();
  const preview = page.getByRole("img", { name: "Skrivskyddad bild" });
  await preview.waitFor();
  await page.waitForFunction(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("#readonlyCanvas");
    const pixel = canvas?.getContext("2d")?.getImageData(960, 540, 1, 1).data;
    return pixel?.[0] === 255 && pixel[1] === 0 && pixel[2] === 0 && pixel[3] === 255;
  });
  await preview.click();
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), revision);
  await page.getByRole("button", { name: "Stäng förhandsvisning" }).click();
  await page.locator("#readonlyCanvas").waitFor({ state: "detached" });
  assert.equal(await page.locator("#readonlyCanvas").count(), 0);
  await page.locator("#undo").click();
  await page.waitForFunction((previous) => document.querySelector<HTMLElement>("#notice")?.dataset.revision !== previous, revision);
  await page.locator("#language").click();
  assert.equal(await page.getByRole("button", { name: "Open read-only preview" }).count(), 1);
  assert.deepEqual(errors, []);
});

test("D02 readonly preview restores keyboard focus after Escape and reopening", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/sv", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  await page.locator(".paper canvas").click();
  const opener = page.locator("#openReadonly");
  const close = page.locator("#closeReadonly");
  const focused = (selector: string) => page.locator(selector).evaluate((node) => document.activeElement === node);
  await opener.focus();
  await page.keyboard.press("Enter");
  assert.equal(await focused("#closeReadonly"), true);
  assert.equal(await page.locator("#readonlyCanvas").count(), 1);
  await page.keyboard.press("Escape");
  await page.locator("#readonlyCanvas").waitFor({ state: "detached" });
  assert.equal(await focused("#openReadonly"), true);
  await page.keyboard.press("Enter");
  assert.equal(await focused("#closeReadonly"), true);
  assert.equal(await page.locator("#readonlyCanvas").count(), 1);
  await close.press("Enter");
  await page.locator("#readonlyCanvas").waitFor({ state: "detached" });
  assert.equal(await focused("#openReadonly"), true);
  assert.equal(await page.locator("#undo").isEnabled(), true);
});

test("D01 Escape cancels an active studio stroke without adding history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/en", url).href);
  const canvas = page.locator(".paper canvas");
  await canvas.waitFor({ state: "visible" });
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 4 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(await page.locator("#undo").isEnabled(), false);
  await canvas.click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
});

test("D02 fullscreen preserves the editor and follows external exit", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/en", url).href);
  await page.locator(".paper canvas").waitFor({ state: "visible" });
  await page.locator(".paper canvas").click();
  const button = page.locator("#fullscreen");
  await button.click();
  await page.waitForFunction(() => document.fullscreenElement?.id === "workspace");
  assert.equal(await button.getAttribute("aria-pressed"), "true");
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.waitForFunction(() => document.querySelector("#fullscreen")?.getAttribute("aria-pressed") === "false");
  assert.equal(await page.locator("#undo").isEnabled(), true);

  const unsupported = await browser.newPage();
  await unsupported.addInitScript(() => Object.defineProperty(document, "fullscreenEnabled", { value: false }));
  await unsupported.goto(new URL("/studio/sv", url).href);
  await unsupported.locator("#workspace").waitFor({ state: "visible" });
  assert.equal(await unsupported.locator("#fullscreen").isDisabled(), true);
  assert.match(await unsupported.locator("#fullscreenStatus").innerText(), /stöds inte/);
});

test("D02 Ctrl wheel zooms the canvas without changing drawing history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/en", url).href);
  const canvas = page.locator(".paper canvas");
  await canvas.waitFor({ state: "visible" });
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  try {
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => Number(document.querySelector<HTMLInputElement>("#zoom")?.value) > 100);
  } finally {
    await page.keyboard.up("Control");
  }
  assert.equal(await page.locator("#undo").isEnabled(), false);
  await page.locator("#centerView").click();
  assert.equal(await page.locator("#zoom").inputValue(), "100");
});

test("D02 Space drag pans without activating the selected text tool", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/en", url).href);
  await page.locator(".paper canvas").waitFor({ state: "visible" });
  await page.locator("#zoomIn").click();
  assert.equal(await page.locator("#panLeft").isEnabled(), true);
  await editorControl(page.locator("#tool")).selectOption("text");
  await page.locator("#caption").fill("Hello");
  const canvas = page.locator(".paper canvas");
  await canvas.focus();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.keyboard.down("Space");
  try {
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 4 });
    await page.mouse.up();
  } finally {
    await page.keyboard.up("Space");
  }
  await page.waitForFunction(() => document.querySelector<HTMLButtonElement>("#panLeft")?.disabled);
  assert.equal(await page.locator("#undo").isEnabled(), false);
  await editorControl(page.locator("#tool")).selectOption("pen");
  await canvas.click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
});

test("D07 exports the visible drawing as a localized PNG download", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const target = window as Window & { lastExport?: Blob };
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      if (blob instanceof Blob) target.lastExport = blob;
      return create(blob);
    };
  });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  const canvas = page.locator("canvas");
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("fill");
  const box = await canvas.boundingBox();
  assert.ok(box);
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.locator('#notice[data-state="saved"]').waitFor();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportera PNG" }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "drawing-e990b8a8-88e6-40a0-81d0-c11a4d214123.png");
  assert.equal(await page.locator("#exportPngStatus").innerText(), "PNG-bilden har exporterats.");
  const result = await page.evaluate(async () => {
    const blob = (window as Window & { lastExport?: Blob }).lastExport;
    if (!blob) throw Error("missingExport");
    const image = await createImageBitmap(blob);
    const surface = document.createElement("canvas");
    surface.width = image.width;
    surface.height = image.height;
    const context = surface.getContext("2d");
    if (!context) throw Error("context");
    context.drawImage(image, 0, 0);
    const pixel = [...context.getImageData(960, 540, 1, 1).data];
    image.close();
    return { type: blob.type, dimensions: [surface.width, surface.height], pixel };
  });
  assert.equal(result.type, "image/png");
  assert.deepEqual(result.dimensions, [1920, 1080]);
  assert.deepEqual(result.pixel, [255, 0, 0, 255]);
  await page.locator("#language").click();
  assert.equal(await page.getByRole("button", { name: "Export PNG" }).count(), 1);
  assert.deepEqual(errors, []);
});

test("D02 simple and advanced modes preserve the same drawing and undo history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const modeModule = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/drawing-ui/editor-mode.js",
  );
  const historyModule = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/drawing-ui/editor-history.js",
  );
  const documentModule = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/drawing-ui/editor-document.js",
  );
  const sessionModule = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/drawing-ui/session.js",
  );
  await page.goto(new URL("/draw/sv", url).href);
  assert.equal((await modeModule).status(), 200);
  assert.equal((await historyModule).status(), 200);
  assert.equal((await documentModule).status(), 200);
  assert.equal((await sessionModule).status(), 200);
  await page.locator('#notice[data-state="notice"]').waitFor();
  assert.ok(await page.locator("#undo").isDisabled());
  assert.ok(await page.locator("#redo").isDisabled());
  assert.ok(await page.locator("#paintLayerDock #layerPanel").isVisible());
  assert.ok(await page.locator("#filterPanel").isHidden());
  assert.equal(await page.locator("#modeStatus").innerText(), "Enkelt läge är aktivt.");
  await openAdvanced(page);
  const canvas = page.locator("canvas");
  const canvasHandle = await canvas.elementHandle();
  assert.ok(canvasHandle);
  const revision = async () => Number(await page.locator("#notice").getAttribute("data-revision"));
  async function commit(action: () => Promise<unknown>) {
    const previous = await revision();
    await action();
    await page.waitForFunction(
      (value) => {
        const notice = document.querySelector<HTMLElement>("#notice");
        return notice?.dataset.state === "saved" && Number(notice.dataset.revision) > value;
      },
      previous,
    );
  }
  async function pixel(expected: number[]) {
    try {
      await page.waitForFunction(
        (values) => {
          const target = document.querySelector("canvas");
          const actual = target?.getContext("2d")?.getImageData(Math.round((target?.width ?? 0) / 2), Math.round((target?.height ?? 0) / 2), 1, 1).data;
          return values.every((value, i) => value === actual?.[i]);
        },
        expected,
      );
    } catch (error) {
      const actual = await page.evaluate(() => {
        const target = document.querySelector("canvas");
        return [...(target?.getContext("2d")?.getImageData(Math.round((target?.width ?? 0) / 2), Math.round((target?.height ?? 0) / 2), 1, 1).data ?? [])];
      });
      throw new Error(`expected ${expected.join(",")}, got ${actual.join(",")}`, { cause: error });
    }
  }
  async function pixelAt(x: number, y: number, expected: number[]) {
    try {
      await page.waitForFunction(
        ({ x, y, values }) => {
          const target = document.querySelector("canvas");
          const actual = target?.getContext("2d")?.getImageData(x, y, 1, 1).data;
          return values.every((value, i) => value === actual?.[i]);
        },
        { x, y, values: expected },
      );
    } catch (error) {
      const actual = await page.evaluate(
        ({ x, y }) => {
          const target = document.querySelector("canvas");
          return [...(target?.getContext("2d")?.getImageData(x, y, 1, 1).data ?? [])];
        },
        { x, y },
      );
      throw new Error(`expected ${expected.join(",")}, got ${actual.join(",")}`, { cause: error });
    }
  }
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("pen");
  const box = await canvas.boundingBox();
  assert.ok(box);
  await commit(() => canvas.click({ position: { x: box.width / 2, y: box.height / 2 } }));
  await pixel([255, 0, 0, 255]);
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await commit(() => page.getByRole("button", { name: "Tillämpa filter" }).click());
  await pixel([0, 255, 255, 255]);
  const afterFilter = await revision();

  await page.getByRole("button", { name: "Enkelt läge" }).click();
  assert.ok(await page.locator("#paintLayerDock #layerPanel").isVisible());
  assert.ok(await page.locator("#filterPanel").isHidden());
  assert.equal(await page.locator("#modeStatus").innerText(), "Enkelt läge är aktivt.");
  assert.equal(await canvasHandle.evaluate((original) => original === document.querySelector("canvas")), true);
  assert.equal(await revision(), afterFilter);
  await pixel([0, 255, 255, 255]);

  await page.locator("#language").click();
  assert.equal(await page.getByRole("button", { name: "Advanced mode" }).count(), 1);
  assert.equal(await page.locator("#modeStatus").innerText(), "Simple mode is active.");
  assert.ok(await page.locator("#paintLayerDock #layerPanel").isVisible());
  await page.locator("#language").click();
  await openAdvanced(page);
  assert.ok(await page.locator("#layerPanel").isVisible());
  assert.ok(await page.locator("#filterPanel").isVisible());
  assert.equal(await revision(), afterFilter);
  assert.ok(await page.locator("#undo").isEnabled());
  await commit(() => page.keyboard.press("Control+z"));
  await pixel([255, 0, 0, 255]);
  assert.ok(await page.locator("#redo").isEnabled());
  await commit(() => page.locator("#redo").click());
  await pixel([0, 255, 255, 255]);
  const activeLayer = await page.locator('#layerList input[type="radio"]:checked').getAttribute("value");
  assert.ok(activeLayer);
  await page.getByRole("button", { name: "Enkelt läge" }).click();
  const activeBox = await canvas.boundingBox();
  assert.ok(activeBox);
  const beforeMidStroke = await revision();
  const sample = await canvasHandle.evaluate((original) => ({
    x: Math.round((original as HTMLCanvasElement).width * 0.5),
    y: Math.round((original as HTMLCanvasElement).height * 0.25),
  }));
  await page.mouse.move(activeBox.x + activeBox.width * 0.2, activeBox.y + activeBox.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(activeBox.x + activeBox.width * 0.4, activeBox.y + activeBox.height * 0.25);
  await page.locator("#modeSwitch").evaluate((element) => (element as HTMLButtonElement).click());
  assert.equal(await page.locator("#modeStatus").innerText(), "Avancerat läge är aktivt.");
  assert.ok(await page.locator("#layerPanel").isVisible());
  assert.equal(await page.locator('#layerList input[type="radio"]:checked').getAttribute("value"), activeLayer);
  assert.equal(await canvasHandle.evaluate((original) => original === document.querySelector("canvas")), true);
  assert.equal(await revision(), beforeMidStroke);
  await page.mouse.move(activeBox.x + activeBox.width * 0.8, activeBox.y + activeBox.height * 0.25);
  await page.mouse.up();
  await page.waitForFunction(
    (value) => Number(document.querySelector<HTMLElement>("#notice")?.dataset.revision) > value,
    beforeMidStroke,
  );
  assert.equal(await revision(), beforeMidStroke + 1);
  await pixelAt(sample.x, sample.y, [0, 255, 255, 255]);
  await commit(() => page.locator("#undo").click());
  await pixelAt(sample.x, sample.y, [255, 255, 255, 255]);
  await commit(() => page.locator("#redo").click());
  await pixelAt(sample.x, sample.y, [0, 255, 255, 255]);
  assert.deepEqual(errors, []);
});

test("D01 drawing shortcuts select tools and leave text entry alone", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const shortcutsModule = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/drawing-ui/shortcuts.js",
  );
  await page.goto(new URL("/draw/sv", url).href);
  assert.equal((await shortcutsModule).status(), 200);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeStatus").click();
  const shortcuts: [string, string][] = [
    ["p", "pen"], ["b", "brush"], ["e", "eraser"], ["g", "fill"], ["i", "picker"],
    ["l", "line"], ["r", "rectangle"], ["o", "ellipse"], ["t", "text"],
  ];
  for (const [key, tool] of shortcuts) {
    await page.keyboard.press(key);
    assert.equal(await editorControl(page.locator("#tool")).inputValue(), tool);
  }
  const caption = page.locator("#caption");
  await caption.fill("text");
  await caption.press("p");
  assert.equal(await caption.inputValue(), "textp");
  assert.equal(await editorControl(page.locator("#tool")).inputValue(), "text");
});

test("D05 invert preview, original, commit and history survive journal reload", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator("canvas");
  const revision = async () => Number(await page.locator("#notice").getAttribute("data-revision"));
  async function waitForSavedRevision(previous: number) {
    await page.waitForFunction(
      (value) => {
        const notice = document.querySelector<HTMLElement>("#notice");
        return notice?.dataset.state === "saved" && Number(notice.dataset.revision) > value;
      },
      previous,
    );
  }
  async function commit(action: () => Promise<unknown>) {
    const previous = await revision();
    await action();
    await waitForSavedRevision(previous);
  }
  async function pixel(x: number, y: number, expected: number[]) {
    await page.waitForFunction(
      ({ x, y, expected }) => {
        const c = document.querySelector("canvas");
        const data = c?.getContext("2d")?.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
        return expected.every((value, i) => value === data?.[i]);
      },
      { x, y, expected },
    );
  }
  async function tapAt(x: number, y: number) {
    const box = await canvas.boundingBox();
    assert.ok(box);
    await canvas.click({ position: { x: box.width * x, y: box.height * y } });
  }
  const original = [255, 0, 0, 255];
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await commit(() => tapAt(0.5, 0.5));
  await pixel(0.5, 0.5, original);
  const afterStroke = await revision();
  assert.ok(await page.locator("#undo").isEnabled());
  assert.ok(await page.locator("#redo").isDisabled());

  const intensity = page.getByRole("slider", { name: "Styrka" });
  assert.equal(await intensity.getAttribute("aria-describedby"), "filterHint filterStatus");
  const preview = page.getByRole("button", { name: "Förhandsvisa" });
  const cancel = page.getByRole("button", { name: "Original" });
  const apply = page.getByRole("button", { name: "Tillämpa filter" });
  await preview.click();
  await pixel(0.5, 0.5, [0, 255, 255, 255]);
  assert.ok(await preview.evaluate((node) => node === document.activeElement));
  assert.equal(await revision(), afterStroke);
  assert.ok(await cancel.isEnabled());
  assert.ok(await apply.isEnabled());

  // The picker samples what the user sees, including an active temporary preview.
  await editorControl(page.locator("#tool")).selectOption("picker");
  await tapAt(0.5, 0.5);
  assert.equal(await editorControl(page.locator("#color")).inputValue(), "#00ffff");
  assert.ok((await page.locator("#filterStatus").innerText()).includes("Förhandsvisar"));
  assert.ok(await cancel.isEnabled());
  await pixel(0.5, 0.5, [0, 255, 255, 255]);
  await editorControl(page.locator("#tool")).selectOption("pen");
  await cancel.click();
  await pixel(0.5, 0.5, original);
  assert.ok(await preview.evaluate((node) => node === document.activeElement));
  assert.equal(await revision(), afterStroke);
  assert.ok(await cancel.isDisabled());
  assert.ok(await apply.isDisabled());
  assert.ok((await page.locator("#filterStatus").innerText()).includes("Den sparade bilden är oförändrad"));

  await intensity.evaluate((node: HTMLInputElement) => {
    node.value = "50";
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(await page.locator("#filterIntensityOutput").innerText(), "50%");
  assert.equal(await revision(), afterStroke);
  await pixel(0.5, 0.5, original);
  assert.ok(await apply.isDisabled(), "changing intensity alone does not preview or commit");
  await preview.click();
  await pixel(0.5, 0.5, [128, 128, 128, 255]);
  assert.equal(await revision(), afterStroke);

  await commit(() => apply.click());
  assert.equal(await revision(), afterStroke + 1);
  assert.ok(await preview.evaluate((node) => node === document.activeElement));
  await pixel(0.5, 0.5, [128, 128, 128, 255]);
  await commit(() => page.locator("#undo").click());
  await pixel(0.5, 0.5, original);
  await commit(() => page.locator("#redo").click());
  await pixel(0.5, 0.5, [128, 128, 128, 255]);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await openAdvanced(page);
  await pixel(0.5, 0.5, [128, 128, 128, 255]);
  assert.ok(await page.locator("#undo").isEnabled());
  assert.ok(await page.locator("#redo").isDisabled());
  assert.ok((await page.locator("#filterStatus").innerText()).includes("Invertering tillämpad"));
  await page.locator("#language").click();
  assert.equal(await page.getByRole("button", { name: "Original" }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "Apply filter" }).count(), 1);
  await page.setViewportSize({ width: 320, height: 780 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []);
});

test("D05 contrast preview and history preserve exact pixels", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator(".paper canvas");
  await editorControl(page.locator("#color")).fill("#a06040");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.locator('#notice[data-state="saved"]').waitFor();
  async function pixel(expected: number[]) {
    await page.waitForFunction((values) => {
      const target = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = target.getContext("2d")?.getImageData(Math.round(target.width / 2), Math.round(target.height / 2), 1, 1).data;
      return values.every((value, i) => value === actual?.[i]);
    }, expected);
  }
  await pixel([160, 96, 64, 255]);
  await page.locator("#filterPreset").selectOption("contrast");
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await pixel([193, 65, 1, 255]);
  await page.getByRole("button", { name: "Original" }).click();
  await pixel([160, 96, 64, 255]);
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await page.getByRole("button", { name: "Tillämpa filter" }).click();
  await pixel([193, 65, 1, 255]);
  assert.match(await page.locator("#filterStatus").innerText(), /Kontrast tillämpad/);
  await page.locator("#undo").click();
  await pixel([160, 96, 64, 255]);
  await page.locator("#redo").click();
  await pixel([193, 65, 1, 255]);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel([193, 65, 1, 255]);
  await page.locator("#language").click();
  assert.equal(await page.locator("#filterContrastOption").textContent(), "Contrast");
});

test("D05 sepia preview, cancel, history and reload preserve exact pixels", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator(".paper canvas");
  await editorControl(page.locator("#color")).fill("#ff0000");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.locator('#notice[data-state="saved"]').waitFor();
  async function pixel(expected: number[]) {
    await page.waitForFunction((values) => {
      const target = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = target.getContext("2d")?.getImageData(Math.round(target.width / 2), Math.round(target.height / 2), 1, 1).data;
      return values.every((value, i) => value === actual?.[i]);
    }, expected);
  }
  await pixel([255, 0, 0, 255]);
  await page.locator("#filterPreset").selectOption("sepia");
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await pixel([100, 89, 69, 255]);
  await page.getByRole("button", { name: "Original" }).click();
  await pixel([255, 0, 0, 255]);
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await page.getByRole("button", { name: "Tillämpa filter" }).click();
  await pixel([100, 89, 69, 255]);
  assert.match(await page.locator("#filterStatus").innerText(), /Sepia tillämpad/);
  await page.locator("#undo").click();
  await pixel([255, 0, 0, 255]);
  await page.locator("#redo").click();
  await pixel([100, 89, 69, 255]);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel([100, 89, 69, 255]);
  await page.locator("#language").click();
  assert.equal(await page.locator("#filterSepiaOption").textContent(), "Sepia");
});

test("D05 remove an individual filter preserves remaining effects and history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator(".paper canvas");
  await editorControl(page.locator("#color")).fill("#ff0000");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.locator('#notice[data-state="saved"]').waitFor();
  async function pixel(expected: number[]) {
    await page.waitForFunction((values) => {
      const target = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = target.getContext("2d")?.getImageData(Math.round(target.width / 2), Math.round(target.height / 2), 1, 1).data;
      return values.every((value, i) => value === actual?.[i]);
    }, expected);
  }
  for (const preset of ["grayscale", "sepia"]) {
    await page.locator("#filterPreset").selectOption(preset);
    await page.getByRole("button", { name: "Förhandsvisa" }).click();
    await page.getByRole("button", { name: "Tillämpa filter" }).click();
  }
  await pixel([103, 91, 71, 255]);
  assert.equal(await page.locator("#filterHistory option").count(), 2);
  await page.locator("#filterHistory").selectOption("0");
  await page.locator("#filterRemove").click();
  await pixel([100, 89, 69, 255]);
  assert.match(await page.locator("#filterRemovalStatus").innerText(), /Filtret togs bort/);
  assert.equal(await page.locator("#filterHistory option").count(), 1);
  assert.equal(await page.locator("#filterHistory").evaluate((el) => el === document.activeElement), true);
  await page.locator("#undo").click();
  await pixel([103, 91, 71, 255]);
  assert.equal(await page.locator("#filterHistory option").count(), 2);
  await page.locator("#redo").click();
  await pixel([100, 89, 69, 255]);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel([100, 89, 69, 255]);
  await openAdvanced(page);
  assert.equal(await page.locator("#filterHistory option").count(), 1);
  await page.locator("#filterRemove").click();
  await pixel([255, 0, 0, 255]);
  assert.equal(await page.locator("#filterPreview").evaluate((el) => el === document.activeElement), true);
});

test("D05 grayscale preview, cancel, commit and history are pixel exact", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  assert.ok(box);
  const revision = async () => Number(await page.locator("#notice").getAttribute("data-revision"));
  async function commit(action: () => Promise<unknown>) {
    const previous = await revision();
    await action();
    await page.waitForFunction(
      (value) => Number(document.querySelector<HTMLElement>("#notice")?.dataset.revision) > value,
      previous,
    );
  }
  async function pixel(expected: number[]) {
    await page.waitForFunction(
      (values) => {
        const target = document.querySelector("canvas");
        const actual = target?.getContext("2d")?.getImageData(Math.round((target?.width ?? 0) / 2), Math.round((target?.height ?? 0) / 2), 1, 1).data;
        return values.every((value, i) => value === actual?.[i]);
      },
      expected,
    );
  }
  await editorControl(page.locator("#color")).fill("#ff0000");
  await commit(() => canvas.click({ position: { x: box.width / 2, y: box.height / 2 } }));
  assert.equal(await page.locator("#filterPreset option[value=grayscale]").textContent(), "Gråskala");
  await page.locator("#filterPreset").selectOption("grayscale");
  const beforePreview = await revision();
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await pixel([76, 76, 76, 255]);
  assert.equal(await revision(), beforePreview);
  await page.getByRole("button", { name: "Original" }).click();
  await pixel([255, 0, 0, 255]);
  assert.equal(await revision(), beforePreview);
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await pixel([76, 76, 76, 255]);
  await commit(() => page.getByRole("button", { name: "Tillämpa filter" }).click());
  await pixel([76, 76, 76, 255]);
  assert.match(await page.locator("#filterStatus").innerText(), /Gråskala tillämpad/);
  await page.locator("#filterPreset").selectOption("invert");
  assert.match(await page.locator("#filterStatus").innerText(), /Redo att förhandsvisa/);
  await page.locator("#filterPreset").selectOption("grayscale");
  await commit(() => page.locator("#undo").click());
  await pixel([255, 0, 0, 255]);
  await commit(() => page.locator("#redo").click());
  await pixel([76, 76, 76, 255]);
  await page.locator("#language").click();
  assert.equal(await page.locator("#filterPreset option[value=grayscale]").textContent(), "Grayscale");
  assert.deepEqual(errors, []);
});

test("D05 preview follows the selected layer and cancels on edits, locks and hidden targets", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator("canvas");
  const revision = async () => Number(await page.locator("#notice").getAttribute("data-revision"));
  async function commit(action: () => Promise<unknown>) {
    const previous = await revision();
    await action();
    await page.waitForFunction(
      (value) => {
        const notice = document.querySelector<HTMLElement>("#notice");
        return notice?.dataset.state === "saved" && Number(notice.dataset.revision) > value;
      },
      previous,
    );
  }
  async function pixel(x: number, y: number, expected: number[]) {
    await page.waitForFunction(
      ({ x, y, expected }) => {
        const c = document.querySelector("canvas");
        const data = c?.getContext("2d")?.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
        return expected.every((value, i) => value === data?.[i]);
      },
      { x, y, expected },
    );
  }
  async function tapAt(x: number, y: number) {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    await canvas.click({ position: { x: box.width * x, y: box.height * y } });
  }
  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await commit(() => tapAt(0.25, 0.25));
  await commit(() => page.getByRole("button", { name: "Nytt lager" }).click());
  await commit(() => tapAt(0.25, 0.25));
  const radios = page.locator('#layerList input[type="radio"]');
  assert.equal(await radios.count(), 2);
  const layerTwoBlue = [0, 0, 255, 255];
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await pixel(0.25, 0.25, [255, 255, 0, 255]);
  const beforeTargetChange = await revision();
  await radios.nth(1).check();
  assert.ok(await page.getByRole("button", { name: "Original" }).isDisabled());
  assert.ok((await page.locator("#filterStatus").innerText()).includes("togs bort"));
  await pixel(0.25, 0.25, layerTwoBlue);
  assert.equal(await revision(), beforeTargetChange);

  await radios.nth(0).check();
  await page.getByRole("button", { name: "Förhandsvisa" }).click();
  await pixel(0.25, 0.25, [255, 255, 0, 255]);
  await editorControl(page.locator("#color")).fill("#ff0000");
  await commit(() => tapAt(0.75, 0.75));
  assert.ok(await page.getByRole("button", { name: "Original" }).isDisabled());
  await pixel(0.25, 0.25, layerTwoBlue);
  await pixel(0.75, 0.75, [255, 0, 0, 255]);

  const preview = page.getByRole("button", { name: "Förhandsvisa" });
  const original = page.getByRole("button", { name: "Original" });
  const apply = page.getByRole("button", { name: "Tillämpa filter" });
  const intensity = page.getByRole("slider", { name: "Styrka" });

  // Locking the current preview target commits one layer operation and clears the preview.
  await preview.click();
  await pixel(0.25, 0.25, [255, 255, 0, 255]);
  const beforeLock = await revision();
  await commit(() => page.getByRole("button", { name: "Lås Lager 2" }).click());
  assert.equal(await revision(), beforeLock + 1);
  assert.ok(await original.isDisabled());
  assert.ok(await apply.isDisabled());
  assert.ok((await page.locator("#filterStatus").innerText()).includes("togs bort"));
  assert.ok(await radios.nth(1).isChecked(), "locking the active layer selects the visible unlocked fallback");
  assert.ok(await intensity.isEnabled());
  await pixel(0.25, 0.25, layerTwoBlue);

  // Return to layer 2, lock the other layer, then hide layer 2 during its active preview.
  await commit(() => page.getByRole("button", { name: "Lås upp Lager 2" }).click());
  await radios.nth(0).check();
  await commit(() => page.getByRole("button", { name: "Lås Lager 1" }).click());
  await preview.click();
  await pixel(0.25, 0.25, [255, 255, 0, 255]);
  const beforeHide = await revision();
  await commit(() => page.getByRole("checkbox", { name: "Dölj Lager 2" }).click());
  assert.equal(await revision(), beforeHide + 1);
  assert.ok(await original.isDisabled());
  assert.ok(await apply.isDisabled());
  assert.ok(await intensity.isDisabled());
  assert.ok((await page.locator("#filterStatus").innerText()).includes("Visa det aktiva lagret"));
  await pixel(0.25, 0.25, layerTwoBlue);
  await commit(() => page.getByRole("checkbox", { name: "Visa Lager 2" }).click());
  assert.ok(await intensity.isEnabled());
  assert.ok((await page.locator("#filterStatus").innerText()).includes("togs bort"));
  assert.deepEqual(errors, []);
});

test("D05 drawing page loads the allowlisted uniform blend module", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const moduleResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/engine/filters/uniform-blend.js",
  );
  await page.goto(new URL("/draw/sv", url).href);
  const response = await moduleResponse;
  assert.equal(response.status(), 200);
  await page.locator('#notice[data-state="notice"]').waitFor();
  assert.deepEqual(errors, []);
});

test("NeonNest home synchronizes reflections, pauses and respects reduced motion", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => { server.close(); });
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  await page.goto(url);
  assert.ok(await page.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth > 0));
  const transforms = () => page.locator(".strip").evaluateAll(nodes =>
    nodes.map(node => new DOMMatrix(getComputedStyle(node).transform).m43));
  const initial = await transforms();
  await page.waitForTimeout(150);
  await page.getByRole("checkbox").check();
  await page.waitForTimeout(100);
  const paused = await transforms();
  assert.equal(paused.length, 4);
  assert.equal(new Set(paused).size, 1);
  assert.notDeepEqual(initial, paused);
  await page.waitForTimeout(100);
  assert.deepEqual(await transforms(), paused);
  await page.getByRole("link", { name: "English" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await page.locator(".strip").first().evaluate(node => getComputedStyle(node).animationName), "none");
  for (const route of ["play", "studio", "draw"]) {
    assert.equal(await page.locator(`a[href="/${route}/en"]`).count(), 1);
  }
  await page.getByRole("button", { name: "Join as a guest" }).click();
  assert.ok(await page.getByLabel("Room code").isVisible());
});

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
    await page.getByRole("button", { name: "Gå med som gäst" }).click();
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

test("D01 D03 L01 drawing, undo/redo and language switch preserve pen and canvas", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 }, hasTouch: true });
  page.setDefaultTimeout(4000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (!response.ok()) errors.push(response.url());
  });
  await page.goto(url);
  await page.getByRole("link", { name: "Prova att rita" }).click();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(errors, []);
  const canvas = page.locator("canvas");
  await canvas.waitFor({ state: "visible" });
  const pixel = async (rgb: number[]) =>
    page.waitForFunction((expected) => {
      const c = document.querySelector("canvas");
      if (!c) return false;
      const color = c
        .getContext("2d")
        ?.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
      return expected.every((value, i) => value === color?.[i]);
    }, rgb);
  const white = [255, 255, 255, 255],
    red = [255, 0, 0, 255];
  await pixel(white);
  await editorControl(page.locator("#color")).fill("#ff0000");
  await page.locator("#paintSize").press("End");
  assert.equal(await page.locator('output[for="size"]').innerText(), "100");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.3, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, y);
  await page.mouse.up();
  await pixel(red);
  await page.getByRole("button", { name: "Ångra" }).click();
  await pixel(white);
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "Redo" }).click();
  await pixel(red);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.waitForFunction(() => (document.querySelector("canvas")?.width ?? 999) < 320);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await pixel(red);
  await page.keyboard.press("Control+z");
  await pixel(white);
  await canvas.tap();
  await pixel(red);
  assert.ok(await page.getByRole("button", { name: "Redo" }).isDisabled());
  await page.getByRole("link", { name: "Back" }).click();
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.deepEqual(errors, []);
});

test("D08 D03 restore multiple tools and history, preserve canvas when storage fails", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1024, height: 850 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const canvas = page.locator("canvas");
  const state = (name: string) => page.locator(`#notice[data-state="${name}"]`).waitFor();
  async function image() {
    await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    return canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  }
  await page.goto(new URL("/draw/sv", url).href);
  await state("notice");
  const warnsOnLeave = () => page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(await warnsOnLeave(), false);
  const blank = await image();
  await canvas.click();
  await state("saved");
  assert.equal(await warnsOnLeave(), false);
  const pen = await image();
  assert.ok(pen !== blank);
  await editorControl(page.locator("#tool")).selectOption("brush");
  await canvas.click({ position: { x: 50, y: 50 } });
  await state("saved");
  const both = await image();
  assert.ok(pen !== both);
  await editorControl(page.locator("#tool")).selectOption("eraser");
  await page.locator("#paintSize").press("End");
  await canvas.click();
  await state("saved");
  const erased = await image();
  assert.ok(erased !== both && erased !== blank);
  await page.locator("#undo").click();
  await state("saved");
  assert.ok((await image()) === both);
  await page.reload();
  await state("restored");
  assert.ok((await image()) === both);
  await page.locator("#redo").click();
  await state("saved");
  assert.ok((await image()) === erased);
  await page.goto(new URL("/draw/en", url).href);
  await state("restored");
  assert.ok((await image()) === erased);
  await page.evaluate(() => {
    const transact = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === "readwrite") throw new DOMException("Test quota", "QuotaExceededError");
      return transact.apply(this, args);
    };
  });
  await canvas.click();
  await state("saveError");
  assert.equal(await warnsOnLeave(), true);
  assert.ok((await page.locator("#notice").innerText()).includes("Could not save"));
  assert.ok((await image()) !== erased);
  await page.locator("#language").click();
  assert.ok((await page.locator("#notice").innerText()).includes("kunde inte sparas"));
  await page.locator("#undo").click();
  assert.ok((await image()) === erased);
  page.once("dialog", (dialog) => { void dialog.accept(); });
  await page.reload();
  await state("restored");
  assert.ok((await image()) === erased);
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException("Test denied", "SecurityError");
    };
  });
  await page.reload();
  await state("loadError");
  await canvas.click();
  assert.ok((await image()) !== blank);
  await state("loadError");
  assert.deepEqual(errors, []);
});

test("D01 D03 D08 line, closed shapes and contiguous fill survive history and reload", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 }, hasTouch: true });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  const canvas = page.locator("canvas");
  const tool = editorControl(page.locator("#tool"));
  const color = editorControl(page.locator("#color"));
  const filled = page.getByRole("checkbox", { name: /Fylld form/ });
  const saved = () => page.locator('#notice[data-state="saved"]').waitFor();
  const white = [255, 255, 255],
    red = [255, 0, 0],
    blue = [0, 0, 255];
  async function pixel(x: number, y: number, expected: number[]) {
    await page.waitForFunction(
      ({ x, y, expected }) => {
        const c = document.querySelector("canvas");
        if (!c) return false;
        const data = c
          .getContext("2d")
          ?.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
        return expected.every((v, i) => v === data?.[i]);
      },
      { x, y, expected },
    );
  }
  async function drag(x: number, y: number, endX: number, endY: number) {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
    await page.mouse.down();
    await page.mouse.move(box.x + endX * box.width, box.y + endY * box.height);
    await page.mouse.up();
    await saved();
  }
  await tool.selectOption({ label: "Rektangel" });
  assert.ok(!(await filled.isChecked()));
  await color.fill("#ff0000");
  await drag(0.25, 0.25, 0.75, 0.75);
  await pixel(0.25, 0.5, red);
  await pixel(0.5, 0.5, white);
  await tool.selectOption({ label: "Fyllning" });
  assert.equal(await filled.count(), 0);
  await page.getByRole("slider", { name: /Tolerans/ }).press("ArrowRight");
  assert.equal(await page.locator('output[for="tolerance"]').innerText(), "1%");
  await color.fill("#0000ff");
  await canvas.tap();
  await saved();
  await pixel(0.5, 0.5, blue);
  await pixel(0.1, 0.1, white);
  await page.locator("#undo").click();
  await pixel(0.5, 0.5, white);
  await page.locator("#redo").click();
  await pixel(0.5, 0.5, blue);
  await tool.selectOption({ label: "Ellips" });
  await filled.check();
  await page.locator("#language").click();
  assert.ok(await page.getByRole("checkbox", { name: "Filled shape" }).isChecked());
  assert.ok((await page.locator("#toolHint").innerText()).includes("circle"));
  await color.fill("#ff0000");
  await drag(0.35, 0.35, 0.65, 0.65);
  await pixel(0.5, 0.5, red);
  await pixel(0.36, 0.36, blue);
  await tool.selectOption({ label: "Straight line" });
  assert.equal(await filled.count(), 0);
  await page.keyboard.down("Shift");
  await drag(0.1, 0.12, 0.9, 0.16);
  await page.keyboard.up("Shift");
  await pixel(0.5, 0.12, red);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel(0.5, 0.12, red);
  await pixel(0.5, 0.5, red);
  await pixel(0.36, 0.36, blue);
  for (let i = 0; i < 4; i++) await page.locator("#undo").click();
  await pixel(0.5, 0.5, white);
  assert.ok(await page.locator("#undo").isDisabled());
  await page.setViewportSize({ width: 320, height: 680 });
  for (const name of ["line", "rectangle", "ellipse", "fill"]) {
    await tool.selectOption(name);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
  assert.deepEqual(errors, []);
});

test("D01 D03 D08 text placement and language switching survive history and reload", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 }, hasTouch: true });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  const canvas = page.locator("canvas");
  const tool = editorControl(page.locator("#tool"));
  await tool.selectOption("text");
  const field = page.getByRole("textbox", { name: "Din text" });
  await field.fill("<hej>");
  await canvas.tap();
  await page.locator("#textDraftDialog").waitFor();
  await page.locator("#textDraftConfirm").click();
  assert.equal(await page.locator("#textDraftInput").getAttribute("aria-invalid"), "true");
  await page.locator("#textDraftCancel").click();
  assert.ok(await page.locator("#undo").isDisabled());
  await field.fill("Hej");
  await page.locator("#language").click();
  assert.equal(await page.getByRole("textbox", { name: "Your text" }).inputValue(), "Hej");
  await page.getByRole("slider", { name: /Text size/ }).press("ArrowRight");
  assert.equal(await page.locator('output[for="textSize"]').innerText(), "73");
  await editorControl(page.locator("#color")).fill("#ff0000");
  const ink = (visible: boolean) =>
    page.waitForFunction((visible) => {
      const c = document.querySelector("canvas");
      if (!c) return false;
      const pixels = c
        .getContext("2d")
        ?.getImageData(c.width / 2, c.height / 2, c.width / 3, c.height / 6).data;
      if (!pixels) return false;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === 255 && pixels[i + 1] === 0) count++;
      return count > 100 === visible;
    }, visible);
  await canvas.tap();
  await page.locator("#textDraftInput").fill("Hej Åsa");
  await page.locator("#textDraftConfirm").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await ink(true);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await ink(true);
  await page.locator("#undo").click();
  await ink(false);
  assert.ok(await page.locator("#undo").isDisabled());
  await page.locator("#redo").click();
  await ink(true);
  await page.setViewportSize({ width: 320, height: 680 });
  await tool.selectOption("text");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []);
});

test("D01 D03 D08 eyedropper and confirmed clearing survive history and reload", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 }, hasTouch: true });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  const canvas = page.locator("canvas");
  const tool = editorControl(page.locator("#tool"));
  const color = editorControl(page.locator("#color"));
  const saved = () => page.locator('#notice[data-state="saved"]').waitFor();
  const white = [255, 255, 255],
    red = [255, 0, 0];
  async function pixel(x: number, y: number, expected: number[]) {
    await page.waitForFunction(
      ({ x, y, expected }) => {
        const c = document.querySelector("canvas");
        if (!c) return false;
        const data = c
          .getContext("2d")
          ?.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
        return expected.every((v, i) => v === data?.[i]);
      },
      { x, y, expected },
    );
  }
  const clear = page.locator("#clear");
  const undo = page.locator("#undo");
  const redo = page.locator("#redo");
  assert.ok(await clear.isDisabled());
  await color.fill("#ff0000");
  await tool.selectOption("pen");
  await canvas.tap();
  await saved();
  await pixel(0.5, 0.5, red);
  await color.fill("#0000ff");
  await tool.selectOption("brush");
  await tool.selectOption({ label: "Pipett" });
  await canvas.tap();
  assert.equal(await color.inputValue(), "#ff0000");
  assert.equal(await tool.inputValue(), "brush");
  await clear.click();
  const dialog = page.getByRole("dialog");
  assert.ok(await dialog.isVisible());
  assert.ok(
    await dialog.getByRole("button", { name: "Avbryt" }).evaluate((b) => b === document.activeElement),
  );
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  assert.ok(!(await dialog.isVisible()));
  await pixel(0.5, 0.5, red);
  await page.locator("#language").click();
  await clear.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await pixel(0.5, 0.5, red);
  await clear.click();
  await dialog.getByRole("button", { name: "Clear layer" }).click();
  await pixel(0.5, 0.5, white);
  await saved();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel(0.5, 0.5, white);
  await undo.click();
  await pixel(0.5, 0.5, red);
  await tool.selectOption("picker");
  await canvas.click({ position: { x: 10, y: 10 } });
  assert.equal(await color.inputValue(), "#ffffff");
  assert.ok(await redo.isEnabled());
  await redo.click();
  await pixel(0.5, 0.5, white);
  await undo.click();
  await undo.click();
  await pixel(0.5, 0.5, white);
  assert.ok(await undo.isDisabled());
  assert.deepEqual(errors, []);
});

test("D02 zoom, pan, eyedropper and text use the same document coordinates", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const bindings = ["editor-controls", "session", "editor-surface", "editor-viewport"].map((name) => page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/drawing-ui/${name}.js`,
  ));
  await page.goto(new URL("/draw/en", url).href);
  for (const response of await Promise.all(bindings)) assert.equal(response.status(), 200);
  const canvas = page.locator("canvas");
  const saved = () => page.locator('#notice[data-state="saved"]').waitFor();
  async function clickAt(x: number, y: number) {
    const box = await canvas.boundingBox();
    assert.ok(box);
    await canvas.click({ position: { x: box.width * x, y: box.height * y } });
  }
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await clickAt(0.55, 0.5);
  await saved();
  await page.locator("#zoomIn").click();
  await page.locator("#zoomIn").click();
  await page.locator("#zoomIn").click();
  await page.locator("#zoomIn").click();
  assert.equal(await page.locator('output[for="zoom"]').innerText(), "200%");
  await page.getByRole("button", { name: "Pan view right" }).click();
  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("picker");
  await clickAt(0.5, 0.5);
  assert.equal(await editorControl(page.locator("#color")).inputValue(), "#ff0000");
  assert.equal(await editorControl(page.locator("#tool")).inputValue(), "pen");

  await editorControl(page.locator("#color")).fill("#00ff00");
  await editorControl(page.locator("#tool")).selectOption("text");
  await page.getByRole("textbox", { name: "Your text" }).fill("A");
  await clickAt(0.5, 0.5);
  await page.locator("#textDraftConfirm").click();
  await saved();
  await page.waitForFunction(() => document.querySelector("canvas")?.width !== 0);
  const inkBounds = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const data = canvas?.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!canvas || !data) return null;
    let count = 0;
    let minX = canvas.width;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        if (data[i] === 0 && data[i + 1] === 255 && data[i + 2] === 0) {
          count++;
          minX = Math.min(minX, x);
        }
      }
    }
    return { count, minX, width: canvas.width };
  });
  assert.ok(inkBounds && inkBounds.count > 20);
  assert.ok(inkBounds.minX >= inkBounds.width * 0.48, JSON.stringify(inkBounds));
  await page.getByRole("button", { name: "Reset view" }).click();
  assert.equal(await page.locator('output[for="zoom"]').innerText(), "100%");
  assert.ok(await page.locator("#panLeft").isDisabled());
  await page.locator("#language").click();
  assert.equal(await page.getByRole("button", { name: "Panorera vyn åt höger" }).count(), 1);
  assert.deepEqual(errors, []);
});

test("D03 D04 D08 layers create, select, hide, undo and recover through the journal", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/en", url).href);
  const canvas = page.locator("canvas");
  async function currentRevision() {
    return Number(await page.locator("#notice").getAttribute("data-revision"));
  }
  async function waitForSavedRevision(previous: number) {
    await page.waitForFunction(
      (revision) => {
        const notice = document.querySelector<HTMLElement>("#notice");
        return notice?.dataset.state === "saved" && Number(notice.dataset.revision) > revision;
      },
      previous,
    );
  }
  async function commit(action: () => Promise<unknown>) {
    const previous = await currentRevision();
    await action();
    await waitForSavedRevision(previous);
  }
  const pixel = async (x: number, y: number, expected: number[]) =>
    page.waitForFunction(
      ({ x, y, expected }) => {
        const c = document.querySelector("canvas");
        const data = c?.getContext("2d")?.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
        return expected.every((value, i) => value === data?.[i]);
      },
      { x, y, expected },
    );
  async function clickAt(x: number, y: number) {
    const box = await canvas.boundingBox();
    assert.ok(box);
    await canvas.click({ position: { x: box.width * x, y: box.height * y } });
  }
  async function dragAt(x: number, y: number, endX: number, endY: number) {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    const previous = await currentRevision();
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * endX, box.y + box.height * endY);
    await page.mouse.up();
    await waitForSavedRevision(previous);
  }
  const white = [255, 255, 255],
    red = [255, 0, 0],
    blue = [0, 0, 255],
    green = [0, 255, 0];
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page, "en");
  const layers = page.locator('#layerList input[type="radio"]');
  assert.equal(await layers.count(), 1);
  assert.ok(await layers.first().isChecked());
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await commit(() => clickAt(0.5, 0.5));
  await pixel(0.5, 0.5, red);

  await commit(() => page.getByRole("button", { name: "New layer" }).click());
  assert.equal(await layers.count(), 2);
  assert.ok(await layers.nth(0).isChecked());
  await commit(() => page.locator("#undo").click());
  assert.equal(await layers.count(), 1);
  await pixel(0.5, 0.5, red);
  await commit(() => page.locator("#redo").click());
  assert.equal(await layers.count(), 2);
  assert.ok(await layers.nth(1).isChecked());
  await layers.nth(0).check();
  assert.ok((await page.locator("#layerStatus").innerText()).includes("Layer 2"));
  await layers.nth(1).check();
  assert.ok((await page.locator("#layerStatus").innerText()).includes("Layer 1"));
  await editorControl(page.locator("#color")).fill("#ff00ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await commit(() => clickAt(0.75, 0.75));
  await pixel(0.75, 0.75, [255, 0, 255]);
  await layers.nth(0).check();
  assert.ok((await page.locator("#layerStatus").innerText()).includes("Layer 2"));

  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await commit(() => clickAt(0.5, 0.5));
  await pixel(0.5, 0.5, blue);
  await editorControl(page.locator("#color")).fill("#00ff00");
  await editorControl(page.locator("#tool")).selectOption("rectangle");
  await page.getByRole("checkbox", { name: "Filled shape" }).check();
  await dragAt(0.2, 0.2, 0.3, 0.3);
  await pixel(0.25, 0.25, green);
  await editorControl(page.locator("#color")).fill("#ffff00");
  await editorControl(page.locator("#tool")).selectOption("text");
  await page.getByRole("textbox", { name: "Your text" }).fill("A");
  await clickAt(0.65, 0.35);
  await commit(() => page.locator("#textDraftConfirm").click());
  await editorControl(page.locator("#color")).fill("#ffffff");
  await editorControl(page.locator("#tool")).selectOption("picker");
  await clickAt(0.5, 0.5);
  assert.equal(await editorControl(page.locator("#color")).inputValue(), "#0000ff");
  assert.ok(await layers.nth(0).isChecked());

  await page.locator("#clear").click();
  await commit(() => page.getByRole("dialog").getByRole("button", { name: "Clear layer" }).click());
  await pixel(0.5, 0.5, red);
  await pixel(0.25, 0.25, white);
  await commit(() => page.locator("#undo").click());
  await pixel(0.5, 0.5, blue);
  await pixel(0.25, 0.25, green);

  await commit(() => page.getByRole("checkbox", { name: "Hide Layer 2" }).click());
  await pixel(0.5, 0.5, red);
  await pixel(0.25, 0.25, white);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await openAdvanced(page, "en");
  assert.equal(await layers.count(), 2);
  assert.ok(!(await page.getByRole("checkbox", { name: "Show Layer 2" }).isChecked()));
  await pixel(0.5, 0.5, red);
  await pixel(0.75, 0.75, [255, 0, 255]);
  await commit(() => page.locator("#undo").click());
  await pixel(0.5, 0.5, blue);
  await pixel(0.25, 0.25, green);
  await commit(() => page.locator("#redo").click());
  await pixel(0.5, 0.5, red);
  assert.deepEqual(errors, []);
});

test("D04 layer lock, opacity, reorder and rename are accessible and journaled", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator("canvas");
  const layerRadios = () => page.locator('#layerList input[type="radio"]');
  async function commit(action: () => Promise<unknown>) {
    const previous = await page.locator("#notice").getAttribute("data-revision").then(Number);
    await action();
    await page.waitForFunction(
      (revision) => {
        const notice = document.querySelector<HTMLElement>("#notice");
        return notice?.dataset.state === "saved" && Number(notice.dataset.revision) > revision;
      },
      previous,
    );
  }
  async function pixel(x: number, y: number, expected: number[]) {
    await page.waitForFunction(
      ({ x, y, expected }) => {
        const c = document.querySelector("canvas");
        const data = c?.getContext("2d")?.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data;
        return expected.every((value, i) => value === data?.[i]);
      },
      { x, y, expected },
    );
  }
  async function tapAt(x: number, y: number) {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    await canvas.click({ position: { x: box.width * x, y: box.height * y } });
  }
  const red = [255, 0, 0],
    blue = [0, 0, 255];

  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await commit(() => tapAt(0.3, 0.3));
  await pixel(0.3, 0.3, red);
  await commit(() => page.getByRole("button", { name: "Nytt lager" }).click());
  assert.equal(await layerRadios().count(), 2);

  // Lock the painted lower layer while it is active; the engine selects the unlocked layer.
  await layerRadios().nth(1).check();
  await commit(() => page.getByRole("button", { name: "Lås Lager 1" }).click());
  assert.ok(await page.getByRole("button", { name: "Lås upp Lager 1" }).getAttribute("aria-pressed") === "true");
  assert.ok(await page.getByRole("button", { name: "Lås upp Lager 1" }).evaluate((node) => node === document.activeElement));
  assert.ok(await layerRadios().nth(1).isDisabled());
  assert.ok(await page.getByRole("checkbox", { name: "Dölj Lager 1" }).isDisabled());
  assert.ok(await page.getByRole("slider", { name: "Opacitet för Lager 1" }).isDisabled());
  assert.ok(await page.getByRole("textbox", { name: "Byt namn på Lager 1" }).isDisabled());
  assert.ok((await page.locator("#layerStatus").innerText()).includes("Lager 2"));

  await editorControl(page.locator("#color")).fill("#0000ff");
  await commit(() => tapAt(0.3, 0.3));
  await pixel(0.3, 0.3, blue);
  await commit(() => page.locator("#undo").click());
  await pixel(0.3, 0.3, red);
  await commit(() => page.locator("#redo").click());
  await pixel(0.3, 0.3, blue);
  await commit(() => page.getByRole("button", { name: "Lås upp Lager 1" }).click());

  // Previewing the slider changes its visible value only; commit occurs on change.
  const opacity = page.getByRole("slider", { name: "Opacitet för Lager 2" });
  const beforeOpacityInput = Number(await page.locator("#notice").getAttribute("data-revision"));
  await opacity.evaluate((node: HTMLInputElement) => {
    node.value = "50";
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(await page.locator('#layerList output').filter({ hasText: "50%" }).count(), 1);
  assert.equal(Number(await page.locator("#notice").getAttribute("data-revision")), beforeOpacityInput);
  await commit(() => opacity.dispatchEvent("change"));
  await pixel(0.3, 0.3, [128, 0, 128]);

  // Bottom-to-top engine indexes appear top-to-bottom in the list. Move Layer 1 over Layer 2.
  await commit(() => page.getByRole("button", { name: "Flytta Lager 1 uppåt" }).click());
  assert.ok(await layerRadios().nth(1).isChecked(), "reordering does not change the active layer");
  assert.ok(await layerRadios().nth(0).evaluate((node) => node === document.activeElement), "focus follows the moved layer when its move button becomes disabled");
  assert.equal(await editorControl(page.locator("#tool")).inputValue(), "pen");
  await pixel(0.3, 0.3, red);
  await commit(() => page.locator("#undo").click());
  await pixel(0.3, 0.3, [128, 0, 128]);
  await commit(() => page.locator("#redo").click());
  await pixel(0.3, 0.3, red);

  const rename = page.getByRole("textbox", { name: "Byt namn på Lager 1" });
  await rename.fill("<bad>");
  await page.getByRole("button", { name: "Spara namn" }).first().click();
  assert.ok((await page.locator("#layerStatus").innerText()).includes("Det gick inte att ändra lagret"));
  assert.equal(await rename.inputValue(), "<bad>");
  assert.ok(await rename.evaluate((node) => node === document.activeElement));
  assert.equal(await page.locator("#layerList script").count(), 0);
  await rename.fill("Sketch");
  await commit(() => page.getByRole("button", { name: "Spara namn" }).first().click());
  assert.equal(await page.getByText("Sketch", { exact: true }).count(), 1);
  assert.ok(await page.getByRole("button", { name: "Spara namn" }).first().evaluate((node) => node === document.activeElement));
  await commit(() => page.locator("#undo").click());
  assert.equal(await page.getByRole("textbox", { name: "Byt namn på Lager 1" }).inputValue(), "Lager 1");
  await commit(() => page.locator("#redo").click());
  assert.equal(await page.getByRole("textbox", { name: "Byt namn på Sketch" }).inputValue(), "Sketch");
  await commit(() => page.getByRole("button", { name: "Lås Lager 2" }).click());
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await openAdvanced(page);
  assert.equal(await page.getByRole("textbox", { name: "Byt namn på Sketch" }).inputValue(), "Sketch");
  assert.ok(await page.getByRole("button", { name: "Lås upp Lager 2" }).isVisible());
  assert.ok(await page.getByRole("slider", { name: "Opacitet för Lager 2" }).isDisabled());
  await pixel(0.3, 0.3, red);
  await commit(() => page.locator("#undo").click());
  assert.ok(await page.getByRole("slider", { name: "Opacitet för Lager 2" }).isEnabled());
  await commit(() => page.locator("#redo").click());
  assert.ok(await page.getByRole("slider", { name: "Opacitet för Lager 2" }).isDisabled());
  await page.setViewportSize({ width: 320, height: 780 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []);
});

test("D04 layer creation disables at 10 with a localized accessible reason", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome",
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const add = page.getByRole("button", { name: "Nytt lager" });
  for (let count = 1; count < 10; count++) await add.click();
  const radios = page.locator('#layerList input[type="radio"]');
  await page.waitForFunction(() => document.querySelectorAll('#layerList input[type="radio"]').length === 10);
  assert.equal(await radios.count(), 10);
  assert.ok(await add.isDisabled());
  assert.ok(await page.locator("#layerLimitHint").isVisible());
  assert.ok((await page.locator("#layerStatus").innerText()).includes("10"));
  assert.deepEqual(await page.locator("#layerLimitHint").getAttribute("hidden"), null);
});

test("D04 duplicate and remove layers with confirmation and restored history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const layers = page.locator('#layerList input[type="radio"]');
  await page.locator('[data-layer-control="duplicate"]').first().click();
  assert.equal(await layers.count(), 2);
  await page.locator('[data-layer-control="remove"]').first().click();
  await page.getByRole("button", { name: "Avbryt", exact: true }).click();
  assert.equal(await layers.count(), 2);
  await page.locator('[data-layer-control="remove"]').first().click();
  await page.getByRole("button", { name: "Ta bort lager", exact: true }).click();
  assert.equal(await layers.count(), 1);
  await page.locator("#undo").click();
  assert.equal(await layers.count(), 2);
  await page.locator("#redo").click();
  assert.equal(await layers.count(), 1);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await openAdvanced(page);
  assert.equal(await layers.count(), 1);
  await page.locator("#undo").click();
  assert.equal(await layers.count(), 2);
});

test("D07 local studio draws, changes language and exports with local storage", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.addInitScript(() => {
    const original = indexedDB.open.bind(indexedDB);
    let opens = 0;
    indexedDB.open = (...args) => { opens++; return original(...args); };
    Object.defineProperty(window, "studioStorageOpens", { get: () => opens });
  });
  await page.goto(new URL("/studio/sv", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  assert.ok(box);
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("fill");
  await canvas.click({ position: { x: box.width * 0.1, y: box.height * 0.1 } });
  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await canvas.scrollIntoViewIfNeeded();
  const strokeBox = await canvas.boundingBox();
  assert.ok(strokeBox);
  await page.mouse.move(strokeBox.x + strokeBox.width * 0.3, strokeBox.y + strokeBox.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(strokeBox.x + strokeBox.width * 0.6, strokeBox.y + strokeBox.height * 0.6, { steps: 5 });
  await page.mouse.up();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await page.locator("#language").click();
  assert.equal(await page.locator("h1").textContent(), "Drawing studio");
  assert.match(await page.locator("#studioIntro").textContent() ?? "", /saved in this browser/);
  assert.equal(await page.locator("#modeSwitch").isVisible(), false);
  await page.locator("#undo").click();
  assert.equal(await page.locator("#redo").isEnabled(), true);
  await page.locator("#redo").click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#exportPng").click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const png = Buffer.concat(chunks);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 1920);
  assert.equal(png.readUInt32BE(20), 1080);
  const pixel = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const surface = document.createElement("canvas");
    surface.width = image.width;
    surface.height = image.height;
    const context = surface.getContext("2d");
    if (!context) throw Error("context");
    context.drawImage(image, 0, 0);
    const result = [...context.getImageData(20, 20, 1, 1).data];
    image.close();
    return result;
  }, png.toString("base64"));
  assert.deepEqual(pixel, [255, 0, 0, 255]);
  await page.locator("#projectStatus").filter({ hasText: /saved/i }).waitFor();
  assert.ok(await page.evaluate(() => (window as unknown as { studioStorageOpens: number }).studioStorageOpens) > 0);
});

test("D07 failed studio autosave keeps the current editor when opening a file", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(new URL("/studio/en?width=640&height=480", url).href);
  await page.locator(".paper canvas").click();
  await page.locator("#projectStatus").filter({ hasText: /saved locally/i }).waitFor();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#saveProject").click();
  const stream = await (await downloadPromise).createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  await page.evaluate(() => { indexedDB.open = () => { throw Error("storageUnavailable"); }; });
  await page.locator(".paper canvas").click({ position: { x: 25, y: 25 } });
  const revision = await page.locator("#notice").getAttribute("data-revision");
  await page.locator("#projectFile").setInputFiles({
    name: "drawing.jbdraw", mimeType: "application/octet-stream", buffer: Buffer.concat(chunks),
  });
  await page.locator("#confirmProject").click();
  await page.locator("#projectStatus").filter({ hasText: /could not be saved/i }).waitFor();
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), revision);
  assert.equal(await page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true);
});

test("D07 importing an existing studio file preserves the original local project", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(new URL("/studio/en?width=640&height=480", url).href);
  await page.locator(".paper canvas").click();
  await page.locator("#projectStatus").filter({ hasText: /saved locally/i }).waitFor();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#saveProject").click();
  const stream = await (await downloadPromise).createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  await page.locator("#projectFile").setInputFiles({
    name: "drawing.jbdraw", mimeType: "application/octet-stream", buffer: Buffer.concat(chunks),
  });
  await page.locator("#projectStatus").filter({ hasText: /saved locally/i }).waitFor();
  await page.locator("#listProjects").click();
  await page.locator("#projectListItems button").nth(1).waitFor();
  assert.equal(await page.locator("#projectListItems button").count(), 2);
  await page.locator("#projectListItems button:not(:disabled)").first().click();
  await page.locator("#projectStatus").filter({ hasText: /opened/i }).waitFor();
  assert.equal(await page.locator("#undo").isEnabled(), true);
});

test("D07 studio recovers local projects on reload and opens the project list", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/en?width=640&height=480", url).href);
  await page.locator(".paper canvas").click();
  await page.locator("#projectStatus").filter({ hasText: /saved/i }).waitFor();
  await page.reload();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await page.locator("#listProjects").click();
  const project = page.locator("#projectListItems button:disabled").first();
  await project.waitFor();
  await page.locator("#closeProjectList").click();
  await page.locator("#undo").click();
  assert.equal(await page.locator("#redo").isEnabled(), true);
});

test("D07 studio project files restore editable history and protect unsaved work", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  const canvas = page.locator(".paper canvas");
  await canvas.click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#saveProject").click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /\.jbdraw$/);
  const stream = await download.createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const file = Buffer.concat(chunks);
  await canvas.click({ position: { x: 30, y: 30 } });
  await page.locator("#projectFile").setInputFiles({ name: "bad.jbdraw", mimeType: "application/octet-stream", buffer: Buffer.from("invalid") });
  await page.locator("#projectStatus").filter({ hasText: /.+/ }).waitFor();
  await page.locator("#projectFile").setInputFiles({ name: "drawing.jbdraw", mimeType: "application/octet-stream", buffer: file });
  await page.locator("#replaceProjectDialog").waitFor();
  await page.locator("#cancelProject").click();
  await page.locator("#projectFile").setInputFiles({ name: "drawing.jbdraw", mimeType: "application/octet-stream", buffer: file });
  await page.locator("#confirmProject").click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await page.locator("#undo").click();
  assert.equal(await page.locator("#redo").isEnabled(), true);
  await page.locator("#redo").click();
  await canvas.click();
});

test("D07 new studio drawing preserves on cancel and resets on confirmation", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/sv", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  await page.locator("canvas").click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await page.locator("#newDrawing").click();
  await page.locator("#cancelNew").click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await page.locator("#language").click();
  await page.locator("#newDrawing").click();
  await page.locator("#confirmNew").click();
  await page.locator("#workspace").waitFor({ state: "visible" });
  assert.equal(await page.locator("h1").textContent(), "Drawing studio");
  assert.equal(await page.locator("#undo").isEnabled(), false);
});

test("D01 size shortcuts update controls without changing the drawing", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/en", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  const size = page.locator("#paintSize");
  await page.locator("h1").click();
  await page.keyboard.press("Shift+Equal");
  assert.equal(await size.inputValue(), "17");
  await page.keyboard.press("Minus");
  assert.equal(await size.inputValue(), "16");
  for (const [value, key] of [["100", "Shift+Equal"], ["1", "Minus"]] as const) {
    await size.fill(value);
    await page.locator("h1").click();
    await page.keyboard.press(key);
    assert.equal(await size.inputValue(), value);
  }
  assert.equal(await page.locator("#undo").isEnabled(), false);
  await editorControl(page.locator("#tool")).selectOption("text");
  await page.locator("#caption").focus();
  await page.keyboard.type("+");
  assert.equal(await size.inputValue(), "1");
});

test("D07 studio validates custom dimensions and exports the new size", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(new URL("/studio/en", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  await page.locator("#newDrawing").click();
  await page.locator("#studioWidth").fill("4096");
  await page.locator("#studioHeight").fill("4096");
  await page.locator("#confirmNew").click();
  assert.equal(await page.locator("#studioSizeError").isVisible(), true);
  await page.locator("#studioWidth").fill("640");
  await page.locator("#studioHeight").fill("480");
  await Promise.all([
    page.waitForURL("**/studio/en?width=640&height=480"),
    page.locator("#confirmNew").click(),
  ]);
  await page.locator("#workspace").waitFor({ state: "visible" });
  assert.equal(await page.locator("#undo").isEnabled(), false);
  const paper = await page.locator(".paper").boundingBox();
  assert.ok(paper);
  assert.ok(Math.abs(paper.width / paper.height - 640 / 480) < 0.02);
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#exportPng").click();
  const stream = await (await downloadPromise).createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const png = Buffer.concat(chunks);
  assert.equal(png.readUInt32BE(16), 640);
  assert.equal(png.readUInt32BE(20), 480);
});

test("D07 dirty studio warns on leaving and preserves the drawing when dismissed", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/sv", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  await page.locator("canvas").click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  const pending = page.waitForEvent("dialog");
  const reload = page.reload({ waitUntil: "commit", timeout: 5000 }).catch(() => null);
  const dialog = await pending;
  assert.equal(dialog.type(), "beforeunload");
  await dialog.dismiss();
  await reload;
  assert.equal(page.isClosed(), false);
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await page.locator("#newDrawing").click();
  await page.locator("#confirmNew").click();
  await page.locator("#workspace").waitFor({ state: "visible" });
  assert.equal(await page.locator("#undo").isEnabled(), false);
});

test("D04 layer blend modes preserve pixels, history and journal recovery", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator(".paper canvas");
  async function commit(action: () => Promise<unknown>) {
    const revision = Number(await page.locator("#notice").getAttribute("data-revision"));
    await action();
    await page.waitForFunction((previous) => {
      const notice = document.querySelector<HTMLElement>("#notice");
      return notice?.dataset.state === "saved" && Number(notice.dataset.revision) > previous;
    }, revision);
  }
  async function pixel(expected: number[]) {
    await page.waitForFunction((values) => {
      const target = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = target.getContext("2d")?.getImageData(Math.round(target.width / 2), Math.round(target.height / 2), 1, 1).data;
      return values.every((value, i) => value === actual?.[i]);
    }, expected);
  }
  async function draw(color: string) {
    await editorControl(page.locator("#color")).fill(color);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    await commit(() => canvas.click({ position: { x: box.width / 2, y: box.height / 2 } }));
  }
  await draw("#ff0000");
  await commit(() => page.getByRole("button", { name: "Nytt lager" }).click());
  await draw("#0000ff");
  await pixel([0, 0, 255, 255]);
  const blend = page.locator('[data-layer-control="blend"]').first();
  assert.ok(await blend.getAttribute("data-layer-id"));
  await commit(() => blend.selectOption("multiply"));
  await pixel([0, 0, 0, 255]);
  await commit(() => page.locator("#undo").click());
  await pixel([0, 0, 255, 255]);
  await commit(() => page.locator("#redo").click());
  await pixel([0, 0, 0, 255]);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel([0, 0, 0, 255]);
  await openAdvanced(page);
  assert.equal(await blend.inputValue(), "multiply");
  await commit(() => blend.selectOption("screen"));
  await pixel([255, 0, 255, 255]);
  await commit(() => blend.selectOption("overlay"));
  await pixel([255, 0, 0, 255]);
  const download = page.waitForEvent("download");
  await page.locator("#exportPng").click();
  const stream = await (await download).createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const png = Buffer.concat(chunks).toString("base64");
  const exported = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const surface = document.createElement("canvas");
    surface.width = bitmap.width;
    surface.height = bitmap.height;
    const context = surface.getContext("2d");
    if (!context) throw Error("missingContext");
    context.drawImage(bitmap, 0, 0);
    const pixel = Array.from(context.getImageData(Math.round(bitmap.width / 2), Math.round(bitmap.height / 2), 1, 1).data);
    bitmap.close();
    return pixel;
  }, png);
  assert.deepEqual(exported, [255, 0, 0, 255]);
});

test("D04 panel preferences preserve drawing history and survive reload", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  const revision = await page.locator("#notice").getAttribute("data-revision");
  const pixel = () => canvas.evaluate((node: HTMLCanvasElement) =>
    Array.from(node.getContext("2d")?.getImageData(Math.round(node.width / 2), Math.round(node.height / 2), 1, 1).data ?? []));
  const before = await pixel();
  await page.locator("#showLayers").uncheck();
  await page.locator("#layerPanel").waitFor({ state: "hidden" });
  await page.locator("#filterPreview").click();
  await page.waitForFunction((previous) => {
    const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
    const actual = node.getContext("2d")?.getImageData(Math.round(node.width / 2), Math.round(node.height / 2), 1, 1).data;
    return previous.some((value, index) => value !== actual?.[index]);
  }, before);
  await page.locator("#showFilters").uncheck();
  await page.locator("#filterPanel").waitFor({ state: "hidden" });
  await page.waitForFunction((previous) => {
    const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
    const actual = node.getContext("2d")?.getImageData(Math.round(node.width / 2), Math.round(node.height / 2), 1, 1).data;
    return previous.every((value, index) => value === actual?.[index]);
  }, before);
  assert.equal(await canvas.isVisible(), true);
  assert.deepEqual(await pixel(), before);
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), revision);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await openAdvanced(page);
  await page.locator("#panelPreferences").waitFor({ state: "visible" });
  assert.equal(await page.locator("#showLayers").isChecked(), false);
  assert.equal(await page.locator("#showFilters").isChecked(), false);
  await page.locator("#layerPanel").waitFor({ state: "hidden" });
  await page.locator("#filterPanel").waitFor({ state: "hidden" });
  await page.locator("#resetPanels").click();
  await page.locator("#layerPanel").waitFor({ state: "visible" });
  await page.locator("#filterPanel").waitFor({ state: "visible" });
  assert.equal(await page.locator("#showLayers").isChecked(), true);
  assert.equal(await page.locator("#showFilters").isChecked(), true);
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), revision);
  assert.deepEqual(await pixel(), before);
  await page.locator("#undo").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.locator("#redo").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  assert.deepEqual(await pixel(), before);
});

test("D04 panel order and size persist without changing the drawing", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  const revision = await page.locator("#notice").getAttribute("data-revision");
  const pixel = () => canvas.evaluate((node: HTMLCanvasElement) =>
    Array.from(node.getContext("2d")?.getImageData(Math.round(node.width / 2), Math.round(node.height / 2), 1, 1).data ?? []));
  const order = () => page.evaluate(() => JSON.parse(localStorage.getItem("jackbox:editor-panel-order:v1") ?? '["filters","tools","colors","history"]') as string[]);
  const before = await pixel();
  assert.deepEqual(await order(), ["filters", "tools", "colors", "history"]);
  await page.locator("#moveFiltersDown").click();
  assert.deepEqual(await order(), ["tools", "filters", "colors", "history"]);
  await page.locator("#panelSize").selectOption("compact");
  assert.equal(await page.locator("#advancedPanels").getAttribute("data-panel-size"), "compact");
  const compactWidth = (await page.locator("#filterPanel").boundingBox())?.width;
  assert.ok(compactWidth);
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), revision);
  assert.deepEqual(await pixel(), before);
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await openAdvanced(page);
  assert.deepEqual(await order(), ["tools", "filters", "colors", "history"]);
  assert.equal(await page.locator("#panelSize").inputValue(), "compact");
  assert.equal(await page.locator("#advancedPanels").getAttribute("data-panel-size"), "compact");
  await page.locator("#panelSize").selectOption("wide");
  assert.equal(await page.locator("#advancedPanels").getAttribute("data-panel-size"), "wide");
  const wideWidth = (await page.locator("#filterPanel").boundingBox())?.width;
  assert.ok(wideWidth && wideWidth > compactWidth);
  await page.locator("#resetPanels").click();
  assert.deepEqual(await order(), ["filters", "tools", "colors", "history"]);
  assert.equal(await page.locator("#panelSize").inputValue(), "normal");
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), revision);
  assert.deepEqual(await pixel(), before);
  await page.locator("#undo").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.locator("#redo").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  assert.deepEqual(await pixel(), before);
});

test("D05 vivid colors preview intensity and history preserve exact pixels", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1080, height: 840 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await openAdvanced(page);
  const canvas = page.locator(".paper canvas");
  await editorControl(page.locator("#color")).fill("#a06040");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.locator('#notice[data-state="saved"]').waitFor();
  async function pixel(expected: number[]) {
    await page.waitForFunction((values) => {
      const target = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = target.getContext("2d")?.getImageData(Math.round(target.width / 2), Math.round(target.height / 2), 1, 1).data;
      return values.every((value, i) => value === actual?.[i]);
    }, expected);
  }
  await pixel([160, 96, 64, 255]);
  await page.locator("#filterPreset").selectOption("vivid");
  await page.locator("#filterIntensity").fill("50");
  await page.locator("#filterPreview").click();
  await pixel([184, 88, 40, 255]);
  await page.locator("#filterIntensity").fill("100");
  await pixel([209, 81, 17, 255]);
  await page.locator("#filterOriginal").click();
  await pixel([160, 96, 64, 255]);
  await page.locator("#filterIntensity").fill("50");
  await page.locator("#filterPreview").click();
  await pixel([184, 88, 40, 255]);
  await page.locator("#filterApply").click();
  await pixel([184, 88, 40, 255]);
  assert.match(await page.locator("#filterStatus").innerText(), /Starka färger tillämpade/);
  await page.locator("#undo").click();
  await pixel([160, 96, 64, 255]);
  await page.locator("#redo").click();
  await pixel([184, 88, 40, 255]);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await pixel([184, 88, 40, 255]);
  await page.locator("#language").click();
  assert.equal(await page.locator("#filterVividOption").textContent(), "Vivid colors");
});

test("D05 pixelate previews blocks and preserves history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 2200, height: 1600 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  // Compare document-aligned blocks at one display pixel per document pixel.
  async function nativeSize() {
    await page.locator(".paper").evaluate((paper: HTMLElement) => {
      paper.style.width = "1920px";
      paper.style.maxWidth = "none";
    });
    await page.waitForFunction(() => {
      const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
      return node.width === 1920 && node.height === 1080;
    });
  }
  await nativeSize();
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("fill");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await page.locator("#size").fill("16");
  await canvas.scrollIntoViewIfNeeded();
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();

  // Find a block containing both colors and calculate its expected mean.
  const sample = await canvas.evaluate((node: HTMLCanvasElement) => {
    const context = node.getContext("2d");
    if (!context) throw Error("missingContext");
    const cx = Math.floor(node.width / 2 / 8) * 8;
    const cy = Math.floor(node.height / 2 / 8) * 8;
    for (let y = cy - 16; y <= cy + 16; y += 8) {
      for (let x = cx - 16; x <= cx + 16; x += 8) {
        const bytes = context.getImageData(x, y, 8, 8).data;
        const sums = [0, 0, 0];
        let alpha = 0;
        for (let i = 0; i < bytes.length; i += 4) {
          const weight = bytes[i + 3] ?? 0;
          alpha += weight;
          for (let c = 0; c < 3; c++) sums[c] = (sums[c] ?? 0) + (bytes[i + c] ?? 0) * weight;
        }
        const mean = sums.map((sum) => Math.round(sum / alpha));
        if ((mean[0] ?? 0) > 0 && (mean[2] ?? 0) > 0)
          return { x, y, mean: [...mean, 255], original: [...bytes.slice(0, 4)] };
      }
    }
    throw Error("missingMixedBlock");
  });
  async function pixel(expected: number[]) {
    try {
      await page.waitForFunction(({ x, y, expected }) => {
        const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
        const actual = node.getContext("2d")?.getImageData(x, y, 1, 1).data;
        return expected.every((value, i) => value === actual?.[i]);
      }, { x: sample.x, y: sample.y, expected }, { timeout: 10000 });
    } catch (error) {
      const actual = await canvas.evaluate((node: HTMLCanvasElement, { x, y }) =>
        Array.from(node.getContext("2d")?.getImageData(x, y, 1, 1).data ?? []), sample);
      throw Error(`Pixel ${sample.x},${sample.y}: expected ${expected}, got ${actual}; ${await page.locator("#filterStatus").innerText()}`, { cause: error });
    }
  }
  await page.locator("#filterPreset").selectOption("pixelate");
  await page.locator("#filterIntensity").fill("100");
  await page.locator("#filterPreview").click();
  await pixel(sample.mean);
  await page.locator("#filterApply").click();
  await pixel(sample.mean);
  const download = page.waitForEvent("download");
  await page.locator("#exportPng").click();
  const stream = await (await download).createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const png = Buffer.concat(chunks).toString("base64");
  const exported = await page.evaluate(async ({ encoded, x, y }) => {
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const surface = document.createElement("canvas");
    surface.width = bitmap.width;
    surface.height = bitmap.height;
    const context = surface.getContext("2d");
    if (!context) throw Error("missingContext");
    context.drawImage(bitmap, 0, 0);
    const result = Array.from(context.getImageData(x, y, 1, 1).data);
    bitmap.close();
    return result;
  }, { encoded: png, x: sample.x, y: sample.y });
  assert.deepEqual(exported, sample.mean);
  await page.locator("#undo").click();
  await pixel(sample.original);
  await page.locator("#redo").click();
  await pixel(sample.mean);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await nativeSize();
  await pixel(sample.mean);
});

test("D05 blur previews a clipped box average and restores history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 2200, height: 1600 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  async function nativeSize() {
    await page.locator(".paper").evaluate((paper: HTMLElement) => {
      paper.style.width = "1920px";
      paper.style.maxWidth = "none";
    });
    await page.waitForFunction(() => {
      const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
      return node.width === 1920 && node.height === 1080;
    });
  }
  await nativeSize();
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("fill");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await page.locator("#size").fill("16");
  await canvas.scrollIntoViewIfNeeded();
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  const sample = await canvas.evaluate((node: HTMLCanvasElement) => {
    const context = node.getContext("2d");
    if (!context) throw Error("missingContext");
    const cx = Math.round(node.width / 2);
    const cy = Math.round(node.height / 2);
    for (let x = cx; x < cx + 24; x++) {
      const bytes = context.getImageData(x - 3, cy - 3, 7, 7).data;
      const sum = [0, 0, 0];
      let alpha = 0;
      for (let i = 0; i < bytes.length; i += 4) {
        const weight = bytes[i + 3] ?? 0;
        alpha += weight;
        for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (bytes[i + c] ?? 0) * weight;
      }
      const mean = sum.map((value) => Math.round(value / alpha));
      const original = [...bytes.slice(96, 100)];
      if ((mean[0] ?? 0) > 0 && (mean[2] ?? 0) > 0)
        return { x, y: cy, mean: [...mean, original[3] ?? 255], original };
    }
    throw Error("missingColorEdge");
  });
  async function pixel(expected: number[]) {
    await page.waitForFunction(({ x, y, expected }) => {
      const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = node.getContext("2d")?.getImageData(x, y, 1, 1).data;
      return expected.every((value, i) => value === actual?.[i]);
    }, { x: sample.x, y: sample.y, expected });
  }
  await page.locator("#filterPreset").selectOption("blur");
  await page.locator("#filterIntensity").fill("100");
  await page.locator("#filterPreview").click();
  await pixel(sample.mean);
  await page.locator("#filterApply").click();
  await pixel(sample.mean);
  await page.locator("#undo").click();
  await pixel(sample.original);
  await page.locator("#redo").click();
  await pixel(sample.mean);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await nativeSize();
  await pixel(sample.mean);
});

test("D05 neon previews edge colors and restores history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 2200, height: 1600 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  async function nativeSize() {
    await page.locator(".paper").evaluate((paper: HTMLElement) => {
      paper.style.width = "1920px";
      paper.style.maxWidth = "none";
    });
    await page.waitForFunction(() => {
      const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
      return node.width === 1920 && node.height === 1080;
    });
  }
  await nativeSize();
  await editorControl(page.locator("#color")).fill("#ff0000");
  await editorControl(page.locator("#tool")).selectOption("fill");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await editorControl(page.locator("#color")).fill("#0000ff");
  await editorControl(page.locator("#tool")).selectOption("pen");
  await page.locator("#size").fill("16");
  await canvas.scrollIntoViewIfNeeded();
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();

  const sample = await canvas.evaluate((node: HTMLCanvasElement) => {
    const context = node.getContext("2d");
    if (!context) throw Error("missingContext");
    const cx = Math.round(node.width / 2);
    const cy = Math.round(node.height / 2);
    for (let x = cx; x < cx + 24; x++) {
      const bytes = context.getImageData(x - 1, cy - 1, 3, 3).data;
      const center = Array.from(bytes.slice(16, 20));
      let edge = 0;
      for (let c = 0; c < 3; c++) {
        const base = center[c] ?? 0;
        const neighbor = (index: number) => base + ((bytes[index + c] ?? 0) - base) * ((bytes[index + 3] ?? 0) / 255);
        edge = Math.max(edge, Math.abs(neighbor(12) - neighbor(20)), Math.abs(neighbor(4) - neighbor(28)));
      }
      const expected = [Math.round(edge * 0.25), Math.round(edge * 0.8), Math.round(edge), center[3] ?? 255];
      if (edge > 0 && expected.some((value, i) => value !== center[i]))
        return { x, y: cy, original: center, expected };
    }
    throw Error("missingColorEdge");
  });
  async function pixel(expected: number[]) {
    await page.waitForFunction(({ x, y, expected }) => {
      const node = document.querySelector(".paper canvas") as HTMLCanvasElement;
      const actual = node.getContext("2d")?.getImageData(x, y, 1, 1).data;
      return expected.every((value, i) => value === actual?.[i]);
    }, { x: sample.x, y: sample.y, expected });
  }
  await page.locator("#filterPreset").selectOption("neon");
  await page.locator("#filterIntensity").fill("100");
  await page.locator("#filterPreview").click();
  await pixel(sample.expected);
  await page.locator("#filterApply").click();
  await pixel(sample.expected);
  await page.locator("#undo").click();
  await pixel(sample.original);
  await page.locator("#redo").click();
  await pixel(sample.expected);
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  await nativeSize();
  await pixel(sample.expected);
});

test("D05 picker samples the composite or active layer without changing history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  const source = page.locator("#pickerSource");
  assert.ok(await source.isHidden());
  await editorControl(page.locator("#tool")).selectOption("fill");
  await editorControl(page.locator("#color")).fill("#ff0000");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.locator("#addLayer").click();
  await page.locator('#layerList input[type="radio"]').nth(0).waitFor();
  await editorControl(page.locator("#color")).fill("#0000ff");
  await canvas.click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.locator('#layerList input[type="radio"]').nth(1).check();
  await editorControl(page.locator("#tool")).selectOption("picker");
  assert.ok(await source.isVisible());
  assert.equal(await source.inputValue(), "composite");
  await canvas.click();
  assert.equal(await editorControl(page.locator("#color")).inputValue(), "#0000ff");
  assert.equal(await editorControl(page.locator("#tool")).inputValue(), "fill");
  await editorControl(page.locator("#tool")).selectOption("picker");
  await source.selectOption("activeLayer");
  await canvas.click();
  assert.equal(await editorControl(page.locator("#color")).inputValue(), "#ff0000");
  assert.equal(await editorControl(page.locator("#tool")).inputValue(), "fill");
  assert.ok(await page.locator('#layerList input[type="radio"]').nth(1).isChecked());
  await page.locator("#undo").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.locator("#undo").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  assert.equal(await page.locator('#layerList input[type="radio"]').count(), 1);
});

test("D04 layer transform rotates and preserves history on cancel undo and redo", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  await page.locator("#layerTransformOpen").waitFor();
  await editorControl(page.locator("#tool")).selectOption("pen");
  await editorControl(page.locator("#color")).fill("#ff0000");
  const canvas = page.locator(".paper canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.60, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.70, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  async function pixel(x: number, y: number) {
    return canvas.evaluate((node: HTMLCanvasElement, point) => {
      const ctx = node.getContext("2d");
      if (!ctx) throw Error("missingContext");
      return Array.from(ctx.getImageData(Math.round(point.x * (node.width - 1)), Math.round(point.y * (node.height - 1)), 1, 1).data);
    }, { x, y });
  }
  const original = await pixel(0.65, 0.5);
  assert.deepEqual(original, [255, 0, 0, 255]);
  const open = page.locator("#layerTransformOpen");
  const dialog = page.locator("#layerTransformDialog");
  await open.click();
  await dialog.waitFor({ state: "visible" });
  await page.locator("#transformDegrees").fill("90");
  await page.locator("#transformScale").fill("1");
  await page.locator("#transformCenterX").fill("0.5");
  await page.locator("#transformCenterY").fill("0.5");
  await page.locator("#layerTransformCancel").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await pixel(0.65, 0.5), original);
  await open.click();
  await page.locator("#transformDegrees").fill("90");
  await page.locator("#transformScale").fill("1");
  await page.locator("#transformCenterX").fill("0.5");
  await page.locator("#transformCenterY").fill("0.5");
  await page.locator("#layerTransformConfirm").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await pixel(0.65, 0.5), [255, 255, 255, 255]);
  assert.deepEqual(await pixel(0.5, 0.7), original);
  await page.locator("#undo").click();
  await page.waitForFunction(() => {
    const canvas = document.querySelector("canvas");
    const ctx = canvas?.getContext("2d");
    return canvas && ctx && ctx.getImageData(Math.round(0.65 * (canvas.width - 1)), Math.round(0.5 * (canvas.height - 1)), 1, 1).data[1] === 0;
  });
  assert.deepEqual(await pixel(0.65, 0.5), original);
  await page.locator("#redo").click();
  await page.waitForFunction(() => {
    const canvas = document.querySelector("canvas");
    const ctx = canvas?.getContext("2d");
    return canvas && ctx && ctx.getImageData(Math.round(0.5 * (canvas.width - 1)), Math.round(0.7 * (canvas.height - 1)), 1, 1).data[1] === 0;
  });
  assert.deepEqual(await pixel(0.5, 0.7), original);
});

test("D04 tool color and history panels retain advanced layout while simple mode stays usable", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  const mode = page.locator("#modeSwitch");
  await mode.click();
  for (const id of ["Tools", "Colors", "History"]) await page.locator(`#show${id}`).uncheck();
  for (const id of ["tools", "colors", "history"]) assert.equal(await page.locator(`#${id}Group`).isVisible(), false);
  await page.locator("#moveHistoryUp").click();
  const order = () => page.locator("#advancedPanels").evaluate((node) =>
    Array.from(node.children).filter((child) => child.id !== "panelPreferences").map((child) => child.id));
  const advancedOrder = await order();
  await mode.click();
  for (const id of ['[data-paint-tool="pen"]', "#paintCustomColor", "#undo"]) assert.equal(await page.locator(id).isVisible(), true);
  await page.locator(".paper canvas").click();
  assert.equal(await page.locator("#undo").isEnabled(), true);
  await mode.click();
  assert.deepEqual(await order(), advancedOrder);
  await page.reload();
  await openAdvanced(page);
  assert.deepEqual(await order(), advancedOrder);
  assert.equal(await page.locator("#showHistory").isChecked(), false);
  await page.locator("#resetPanels").click();
  for (const id of ["tools", "colors", "history"]) assert.equal(await page.locator(`#${id}Group`).isVisible(), true);
});

test("D03 journal budget warning survives reload and language changes", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  await page.evaluate(async () => {
    const { DrawingDocument, DrawingOperation } = await import("@jackbox/types/drawing");
    const { savePenJournal } = await import("@jackbox/drawing-engine/journal");
    const layerId = crypto.randomUUID();
    const initial = DrawingDocument.parse({
      drawingId: "e990b8a8-88e6-40a0-81d0-c11a4d214123", formatVersion: 1, engineVersion: "0.14.0", revision: 0,
      width: 16, height: 16, background: "#ffffffff", committedFilters: [],
      orderedLayers: [{ id: layerId, name: "Lager", visible: true, locked: false, opacity: 1, blendMode: "normal" }],
    });
    const operations = Array.from({ length: 7500 }, (_, baseRevision) => DrawingOperation.parse({
      drawingId: initial.drawingId, formatVersion: 1, opId: crypto.randomUUID(), baseRevision,
      kind: "layerRename", payload: { layerId, name: `Lager ${baseRevision} Å` },
    }));
    const result = await savePenJournal("web-playground", initial, operations);
    if (result.budget !== "warning") throw Error("missingBudgetWarning");
  });
  await page.reload();
  const warning = page.locator("#journalBudgetNotice");
  await warning.waitFor({ state: "visible", timeout: 60000 });
  assert.match(await warning.innerText(), /lagringsgränsen/);
  await page.locator("#language").click();
  assert.match(await warning.innerText(), /storage limit/);
});

test("D08 recovers a checkpointed stroke after closing its tab", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const href = new URL("/draw/sv", url).href;
  await page.goto(href);
  await page.locator('#notice[data-state="notice"]').waitFor();
  const canvas = page.locator(".paper canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 12 });
  const hasCheckpoint = (target: typeof page) => target.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("jackbox-pen-journals", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const request = db.transaction("documents").objectStore("documents")
          .get(["web-playground", "e990b8a8-88e6-40a0-81d0-c11a4d214123"]);
        request.onsuccess = () => resolve(Boolean(request.result?.draft));
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
  let checkpointed = false;
  for (let i = 0; i < 80 && !checkpointed; i++) {
    checkpointed = await hasCheckpoint(page);
    if (!checkpointed) await page.waitForTimeout(250);
  }
  assert.equal(checkpointed, true);
  await page.close();
  const restored = await context.newPage();
  await restored.goto(href);
  await restored.locator("#workspace").waitFor({ state: "visible" });
  assert.equal(await restored.locator("#notice").getAttribute("data-state"), "restored");
  await restored.waitForFunction(() => {
    const node = document.querySelector("canvas");
    const ctx = node?.getContext("2d");
    return node && ctx && (ctx.getImageData(Math.round(node.width * 0.5), Math.round(node.height * 0.5), 1, 1).data[0] ?? 255) < 255;
  });
  await restored.locator("#undo").click();
  await restored.locator('#notice[data-state="saved"]').waitFor();
  await restored.reload();
  await restored.locator('#notice[data-state="restored"]').waitFor();
  const beforeCancel = await restored.locator("#notice").getAttribute("data-revision");
  const restoredCanvas = restored.locator(".paper canvas");
  await restoredCanvas.scrollIntoViewIfNeeded();
  const restoredBox = await restoredCanvas.boundingBox();
  assert.ok(restoredBox);
  await restored.mouse.move(restoredBox.x + restoredBox.width * 0.3, restoredBox.y + restoredBox.height * 0.4);
  await restored.mouse.down();
  await restored.mouse.move(restoredBox.x + restoredBox.width * 0.7, restoredBox.y + restoredBox.height * 0.4, { steps: 6 });
  await restored.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  checkpointed = false;
  for (let i = 0; i < 80 && !checkpointed; i++) {
    checkpointed = await hasCheckpoint(restored);
    if (!checkpointed) await restored.waitForTimeout(250);
  }
  assert.equal(checkpointed, true);
  await restored.keyboard.press("Escape");
  await restored.mouse.up();
  await restored.locator('#notice[data-state="saved"]').waitFor();
  assert.equal(await restored.locator("#notice").getAttribute("data-revision"), beforeCancel);
  assert.equal(await hasCheckpoint(restored), false);
  await editorControl(restored.locator("#tool")).selectOption("rectangle");
  await restoredCanvas.scrollIntoViewIfNeeded();
  const shapeBox = await restoredCanvas.boundingBox();
  assert.ok(shapeBox);
  await restored.mouse.move(shapeBox.x + shapeBox.width * 0.3, shapeBox.y + shapeBox.height * 0.3);
  await restored.mouse.down();
  await restored.mouse.move(shapeBox.x + shapeBox.width * 0.6, shapeBox.y + shapeBox.height * 0.6, { steps: 6 });
  await restored.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  checkpointed = false;
  for (let i = 0; i < 80 && !checkpointed; i++) {
    checkpointed = await hasCheckpoint(restored);
    if (!checkpointed) await restored.waitForTimeout(250);
  }
  assert.equal(checkpointed, true);
  await restored.close();
  const shapeRestored = await context.newPage();
  await shapeRestored.goto(href);
  await shapeRestored.locator('#notice[data-state="restored"]').waitFor();
  assert.notEqual(await shapeRestored.locator("#notice").getAttribute("data-revision"), beforeCancel);
  await shapeRestored.locator("#undo").click();
  await shapeRestored.locator('#notice[data-state="saved"]').waitFor();
});

test("D01 unsupported text is rejected before committing", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  await editorControl(page.locator("#tool")).selectOption("text");
  await page.locator(".paper canvas").click();
  const input = page.locator("#textDraftInput");
  await input.fill("Hej 🙂");
  await page.locator("#textDraftConfirm").click();
  assert.equal(await input.getAttribute("aria-invalid"), "true");
  assert.match(await page.locator("#textError").innerText(), /Typsnittet/);
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), "0");
  await input.fill("Hej Åsa");
  await page.locator("#textDraftConfirm").click();
  await page.locator("#textDraftDialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), "1");
  await page.locator("#undo").click();
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), "2");
});

test("D09 external images are blocked while text input remains available", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  await page.locator("#workspace").waitFor({ state: "visible" });
  const result = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const input = document.querySelector<HTMLInputElement>("#caption");
    if (!canvas || !input) throw Error("missingEditor");
    const image = new DataTransfer();
    image.items.add(new File([new Uint8Array([137, 80, 78, 71])], "image.png", { type: "image/png" }));
    const paste = new ClipboardEvent("paste", { clipboardData: image, bubbles: true, cancelable: true });
    const drop = new DragEvent("drop", { dataTransfer: image, bubbles: true, cancelable: true });
    canvas.dispatchEvent(paste);
    canvas.dispatchEvent(drop);
    const text = new DataTransfer();
    text.setData("text/plain", "hello");
    const textPaste = new ClipboardEvent("paste", { clipboardData: text, bubbles: true, cancelable: true });
    input.dispatchEvent(textPaste);
    return { paste: paste.defaultPrevented, drop: drop.defaultPrevented, text: textPaste.defaultPrevented };
  });
  assert.deepEqual(result, { paste: true, drop: true, text: false });
  assert.equal(await page.locator("#notice").getAttribute("data-revision"), "0");
});

test("D02 simple mode protects hidden and locked layers", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  const mode = page.locator("#modeSwitch");
  const notice = page.locator("#editableLayerNotice");
  const canvas = page.locator(".paper canvas");
  const revision = () => page.locator("#notice").getAttribute("data-revision");
  await mode.click();
  await page.locator('#layerList [data-layer-control="lock"]').first().click();
  const lockedRevision = await revision();
  await mode.click();
  await notice.waitFor({ state: "visible" });
  await canvas.click();
  assert.equal(await revision(), lockedRevision);
  await page.locator("#language").click();
  assert.match(await page.locator("#editableLayerAction").innerText(), /Create/);
  await page.locator("#editableLayerAction").click();
  await notice.waitFor({ state: "hidden" });
  assert.notEqual(await revision(), lockedRevision);
  await canvas.click();
  const drawnRevision = await revision();
  await page.locator("#undo").click();
  assert.notEqual(await revision(), drawnRevision);
  await page.locator("#undo").click();
  await notice.waitFor({ state: "visible" });
  await mode.click();
  await notice.waitFor({ state: "hidden" });
  await page.locator('#layerList [data-layer-control="lock"]').first().click();
  await page.locator('#layerList [data-layer-control="visibility"]').first().uncheck();
  const hiddenRevision = await revision();
  await mode.click();
  await notice.waitFor({ state: "visible" });
  await canvas.click();
  assert.equal(await revision(), hiddenRevision);
});

test("D04 layer translation and drag preserve local history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  await page.locator("#modeSwitch").click();
  await editorControl(page.locator("#tool")).selectOption("pen");
  await editorControl(page.locator("#color")).fill("#ff0000");
  const canvas = page.locator(".paper canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.25);
  async function waitPixel(x: number, y: number, green: number) {
    await page.waitForFunction(({ x, y, green }) => {
      const node = document.querySelector("canvas");
      const ctx = node?.getContext("2d");
      return node && ctx && ctx.getImageData(Math.round(x * (node.width - 1)), Math.round(y * (node.height - 1)), 1, 1).data[1] === green;
    }, { x, y, green });
  }
  await waitPixel(0.25, 0.25, 0);
  await page.locator("#layerTransformOpen").click();
  await page.locator("#transformOffsetX").fill("0.25");
  await page.locator("#transformOffsetY").fill("0.25");
  await page.locator("#layerTransformCancel").click();
  await waitPixel(0.25, 0.25, 0);
  await page.locator("#layerTransformOpen").click();
  await page.locator("#transformOffsetX").fill("0.25");
  await page.locator("#transformOffsetY").fill("0.25");
  await page.locator("#layerTransformConfirm").click();
  await waitPixel(0.5, 0.5, 0);
  await waitPixel(0.25, 0.25, 255);
  await page.locator("#undo").click();
  await waitPixel(0.25, 0.25, 0);
  await page.locator("#redo").click();
  await waitPixel(0.5, 0.5, 0);
  await page.locator("#addLayer").click();
  const rows = page.locator("#layerList li");
  const ids = page.locator('#layerList input[type="radio"]');
  const before = await ids.evaluateAll((nodes: HTMLInputElement[]) => nodes.map((node) => node.value));
  assert.equal(before.length, 2);
  await rows.nth(1).locator('[draggable="true"]').scrollIntoViewIfNeeded();
  await rows.nth(0).locator('[draggable="true"]').dragTo(rows.nth(1).locator('[draggable="true"]'));
  await page.waitForFunction((previous) => {
    const first = document.querySelector<HTMLInputElement>('#layerList input[type="radio"]');
    return first && first.value !== previous;
  }, before[0]);
  assert.deepEqual(await ids.evaluateAll((nodes: HTMLInputElement[]) => nodes.map((node) => node.value)), [...before].reverse());
  await page.locator("#undo").click();
  assert.deepEqual(await ids.evaluateAll((nodes: HTMLInputElement[]) => nodes.map((node) => node.value)), before);
});

test("D04 layer merge preserves pixels and history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  await page.locator("#layerMergeOpen").waitFor();
  const merge = page.locator("#layerMergeOpen");
  assert.equal(await merge.isDisabled(), true);
  const canvas = page.locator(".paper canvas");
  async function dot(x: number, color: string) {
    await editorControl(page.locator("#color")).fill(color);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.5);
  }
  async function waitPixel(x: number, rgb: number[]) {
    await page.waitForFunction(({ x, rgb }) => {
      const node = document.querySelector("canvas");
      const ctx = node?.getContext("2d");
      if (!node || !ctx) return false;
      const p = ctx.getImageData(Math.round(x * (node.width - 1)), Math.round(0.5 * (node.height - 1)), 1, 1).data;
      return rgb.every((value, i) => p[i] === value);
    }, { x, rgb });
  }
  await dot(0.35, "#ff0000");
  await waitPixel(0.35, [255, 0, 0, 255]);
  await page.locator("#addLayer").click();
  await dot(0.65, "#0000ff");
  await waitPixel(0.65, [0, 0, 255, 255]);
  assert.equal(await merge.isEnabled(), true);
  const layers = page.locator('#layerList input[type="radio"]');
  assert.equal(await layers.count(), 2);
  const dialog = page.locator("#layerMergeDialog");
  await merge.click();
  await dialog.waitFor({ state: "visible" });
  await page.locator("#layerMergeCancel").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await layers.count(), 2);
  await merge.click();
  await page.locator("#layerMergeConfirm").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await layers.count(), 1);
  await waitPixel(0.35, [255, 0, 0, 255]);
  await waitPixel(0.65, [0, 0, 255, 255]);
  await page.locator("#undo").click();
  assert.equal(await layers.count(), 2);
  await waitPixel(0.35, [255, 0, 0, 255]);
  await waitPixel(0.65, [0, 0, 255, 255]);
  await page.locator("#redo").click();
  assert.equal(await layers.count(), 1);
  await waitPixel(0.35, [255, 0, 0, 255]);
  await waitPixel(0.65, [0, 0, 255, 255]);
  assert.equal(await merge.isDisabled(), true);
});

test("D05 composite filter follows layer filters and preserves history", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
  await page.goto(new URL("/studio/sv?width=640&height=480", url).href);
  await page.locator("#modeSwitch").click();
  const canvas = page.locator(".paper canvas");
  async function dot(x: number, color: string) {
    await editorControl(page.locator("#color")).fill(color);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    assert.ok(box);
    await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.5);
  }
  async function waitPixel(x: number, rgb: number[]) {
    await page.waitForFunction(({ x, rgb }) => {
      const node = document.querySelector("canvas");
      const ctx = node?.getContext("2d");
      if (!node || !ctx) return false;
      const p = ctx.getImageData(Math.round(x * (node.width - 1)), Math.round(0.5 * (node.height - 1)), 1, 1).data;
      return rgb.every((value, i) => p[i] === value);
    }, { x, rgb });
  }
  await dot(0.3, "#ff0000");
  await waitPixel(0.3, [255, 0, 0, 255]);
  await page.locator("#filterPreset").selectOption("invert");
  await page.locator("#filterPreview").click();
  await page.locator("#filterApply").click();
  await waitPixel(0.3, [0, 255, 255, 255]);
  await page.locator("#addLayer").click();
  await dot(0.7, "#0000ff");
  await waitPixel(0.7, [0, 0, 255, 255]);
  await page.locator("#filterTarget").selectOption("composite");
  await page.locator("#filterPreview").click();
  await waitPixel(0.3, [255, 0, 0, 255]);
  await waitPixel(0.7, [255, 255, 0, 255]);
  await page.locator("#filterOriginal").click();
  await waitPixel(0.3, [0, 255, 255, 255]);
  await waitPixel(0.7, [0, 0, 255, 255]);
  await page.locator("#filterPreview").click();
  await page.locator("#filterApply").click();
  await waitPixel(0.3, [255, 0, 0, 255]);
  await waitPixel(0.7, [255, 255, 0, 255]);
  await page.locator("#undo").click();
  await waitPixel(0.3, [0, 255, 255, 255]);
  await waitPixel(0.7, [0, 0, 255, 255]);
  await page.locator("#redo").click();
  await waitPixel(0.3, [255, 0, 0, 255]);
  await waitPixel(0.7, [255, 255, 0, 255]);
  const download = page.waitForEvent("download");
  await page.locator("#exportPng").click();
  const stream = await (await download).createReadStream();
  assert.ok(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const pixels = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw Error("missingContext");
    context.drawImage(image, 0, 0);
    image.close();
    return [0.3, 0.7].map((x) => Array.from(context.getImageData(Math.round(x * (canvas.width - 1)), Math.round(0.5 * (canvas.height - 1)), 1, 1).data));
  }, Buffer.concat(chunks).toString("base64"));
  assert.deepEqual(pixels, [[255, 0, 0, 255], [255, 255, 0, 255]]);
});

test("A01 A02 A03 account panel uses an isolated synthetic gateway", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const assets = new Map([
    ["/apps/web/src/account-panel.js", new URL("../src/account-panel.js", import.meta.url)],
    ["/apps/web/src/account-flow.js", new URL("../src/account-flow.js", import.meta.url)],
    ["/modules/localization/index.js", new URL("../../../modules/localization/index.js", import.meta.url)],
  ]);
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const asset = assets.get(path);
    if (asset) {
      await route.fulfill({ contentType: "text/javascript", body: await readFile(asset, "utf8") });
    } else if (path === "/account-test") {
      await route.fulfill({ contentType: "text/html", body: `<!doctype html><main></main>
        <script type="module">
          import { mountAccountPanel } from "/apps/web/src/account-panel.js";
          const guest = { kind: "guest", guestId: "test-guest" };
          const account = { kind: "account", accountId: "test-account" };
          const gateway = {
            async resumeSession() { return null; },
            async startGuest() { return guest; },
            async signUp() {},
            async resetPassword() {},
            async signIn(email, password, remember) {
              if (email !== "test@example.invalid" || password !== "test-only" || !remember) throw Error();
              return account;
            },
            async signOut() {},
            async upgradeGuest() {}
          };
          mountAccountPanel(document.querySelector("main"), gateway, "sv");
        </script>` });
    } else {
      await route.abort();
    }
  });
  await page.goto(new URL("/account-test", url).href);
  const status = page.getByRole("status");
  await status.getByText("Utloggad").waitFor();
  await page.getByRole("button", { name: "Fortsätt som gäst" }).click();
  await status.getByText("Gäst").waitFor();
  const email = page.getByLabel("E-post");
  const password = page.getByLabel("Lösenord");
  await email.fill("test@example.invalid");
  await password.fill("test-only");
  await page.getByRole("button", { name: "Skapa konto" }).click();
  await status.getByText("Om registreringen lyckades kan du verifiera din e-post.").waitFor();
  assert.equal(await password.inputValue(), "");
  await page.getByRole("button", { name: "Återställ lösenord" }).click();
  await status.getByText("Om adressen är registrerad kan du återställa lösenordet.").waitFor();
  await password.fill("test-only");
  const remember = page.getByLabel("Kom ihåg mig på den här datorn");
  const hintId = await remember.getAttribute("aria-describedby");
  assert.ok(hintId);
  assert.match(await page.locator(`#${hintId}`).innerText(), /delad dator/);
  await remember.check();
  await page.getByRole("button", { name: "Logga in" }).click();
  await status.getByText("Inloggad").waitFor();
  assert.equal(await password.inputValue(), "");
  await page.getByRole("button", { name: "Logga ut överallt" }).click();
  await status.getByText("Utloggad").waitFor();
});

test("D02 local guest editor restores drawing and layer visibility with the studio layout", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : "chrome", headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(new URL("/draw/sv", url).href);
  await page.locator("#quickFilters").waitFor();
  assert.equal(await page.locator("#modeSwitch").isVisible(), false);
  assert.equal(await page.locator("#newDrawing").count(), 0);
  assert.ok(await page.locator(".studio-quick #exportPng").isVisible());
  await page.locator(".paper canvas").click();
  await page.locator('#notice[data-state="saved"]').waitFor();
  await page.locator("#showLayers").uncheck();
  await page.evaluate(() => localStorage.setItem("jackbox:guest-editor-mode:v1", "{invalid"));
  await page.reload();
  await page.locator('#notice[data-state="restored"]').waitFor();
  assert.equal(await page.locator("#paintLayerDock").isVisible(), false);
  await page.locator("#showLayers").check();
  assert.ok(await page.locator("#layerList .layer-options").isVisible());
  await page.locator("#undo").click();
  assert.ok(await page.locator("#redo").isEnabled());
});
