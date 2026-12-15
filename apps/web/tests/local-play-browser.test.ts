import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright-core";
import { encodePenJournal } from "@jackbox/drawing-engine/journal";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

test("local network drawing restores saves and submits through the web gateway", async (t) => {
  const room = roomFixture();
  const sessionId = randomUUID();
  const drawingId = randomUUID();
  const layerId = randomUUID();
  const protectedLayerId = randomUUID();
  room.activeSessionSummary = { sessionId: sessionId as never, phaseKey: "draw", phaseRevision: 1 };
  const initial = { drawingId, formatVersion: 1, engineVersion: "0.14.0", revision: 0,
    width: 1920, height: 1080, background: "#ffffffff", committedFilters: [],
    orderedLayers: [
      { id: protectedLayerId, name: "Previous", visible: true, locked: false, opacity: 1, blendMode: "normal" },
      { id: layerId, name: "1", visible: true, locked: false, opacity: 1, blendMode: "normal" },
    ] };
  const operations: import("@jackbox/types/drawing").DrawingOperation[] = [];
  let submitted = false;
  let previews = 0;
  let offline = false;
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const input = raw ? JSON.parse(raw) : {};
    const json = (value: unknown) => { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value)); };
    if (req.url === "/guest") return json({ token: "test-token" });
    if (req.headers.authorization !== "Bearer test-token") { res.writeHead(401).end(); return; }
    if (offline) { res.writeHead(503).end(); return; }
    if (req.url === "/commands") {
      if (input.kind === "createRoom") return json({ room, playerId: room.hostPlayerId });
      if (input.kind === "submitDrawing") submitted = true;
      return json({ schemaVersion: 1, commandId: input.commandId, ok: true, latestRevision: 1 });
    }
    if (req.url?.startsWith("/rooms/")) return json(room);
    if (req.url?.startsWith("/sessions/")) return json({ schemaVersion: 1, roomId: room.roomId, sessionId,
      gameKey: "draw-and-vote", phaseRevision: 1, serverTimeMs: Date.now(),
      clock: { paused: false, deadlineMs: Date.now() + 180000 }, ownPermissions: ["draw", "watch"],
      phase: { phaseKey: "draw", drawingId, prompt: "Draw a tree" } });
    if (req.url === `/live/${sessionId}`) return json([{ drawingId, playerId: room.hostPlayerId, nickname: "Robin" }]);
    if (req.url === `/live/${sessionId}/${drawingId}`) {
      if (req.method === "POST") { previews++; return json({ accepted: true }); }
      return json({ revision: operations.length,
        png: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=" });
    }
    if (req.url?.startsWith("/drawings/") && req.method === "GET") {
      const journal = await encodePenJournal(initial as never, operations);
      return json({ journal: Buffer.from(journal).toString("base64"), revision: operations.length, layerId, writableLayers: [layerId] });
    }
    if (req.url?.startsWith("/drawings/") && req.method === "POST") {
      operations.push(...(input.operations ?? []));
      return json({ revision: 1, result: { drawingRevision: operations.length, layerId } });
    }
    res.writeHead(404).end();
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const previous = process.env.JACKBOX_API_URL;
  process.env.JACKBOX_API_URL = `http://127.0.0.1:${address.port}`;
  t.after(() => { if (previous === undefined) delete process.env.JACKBOX_API_URL; else process.env.JACKBOX_API_URL = previous; api.close(); });
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (value: string) => {
      document.documentElement.dataset.copiedInvite = value;
    } } });
  });
  const page = await context.newPage();
  await page.goto(new URL(`/play/en?code=${room.code}`, url).href);
  assert.equal(await page.locator('[name="code"]').inputValue(), room.code);
  await page.locator('[name="name"]').fill("Robin");
  await page.getByRole("button", { name: "Create room" }).click();
  assert.ok(await page.locator("#invite-link").count(), await page.locator("body").innerText());
  assert.equal(await page.locator("#invite-link").inputValue(), new URL(`/play/en?code=${room.code}`, url).href);
  await page.getByRole("button", { name: "Copy link" }).click();
  await page.getByText("Link copied").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.copiedInvite),
    new URL(`/play/en?code=${room.code}`, url).href);
  assert.equal(await page.evaluate(() => localStorage.getItem("jackbox.guestNickname")), "Robin");
  await page.getByRole("link", { name: "Draw", exact: true }).click();
  await page.locator("#submit").waitFor();
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>("#submit")?.disabled);
  const drawingUrl = page.url();
  offline = true;
  await page.getByText("The connection to the game server was lost.").waitFor({ timeout: 10000 });
  assert.equal(page.url(), drawingUrl);
  offline = false;
  await page.getByText("The connection to the game server has been restored.").waitFor({ timeout: 10000 });
  assert.equal(page.url(), drawingUrl);
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  assert.ok(box);
  const preview = page.waitForResponse((response) => response.url().includes("/play/api/live/") && response.request().method() === "POST");
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 50, { steps: 4 });
  await preview;
  await page.mouse.up();
  await page.getByText("Saved", { exact: true }).waitFor();
  assert.ok(operations.length > 0);
  assert.ok(previews > 0);
  const saved = () => page.waitForResponse((response) =>
    response.url().includes("/play/api/drawings/") && response.request().method() === "POST");
  const undone = saved();
  await page.locator("#undo").click();
  await undone;
  assert.equal(operations.at(-1)?.kind, "undo");
  const redone = saved();
  await page.locator("#redo").click();
  await redone;
  assert.equal(operations.at(-1)?.kind, "redo");
  await page.locator("#modeSwitch").click();
  await page.locator("#layerPanel").waitFor();
  const protectedSelect = page.locator(`[data-layer-id="${protectedLayerId}"][data-layer-control="select"]`);
  assert.equal(await protectedSelect.isDisabled(), true);
  const protectedOpacity = page.locator(`[data-layer-id="${protectedLayerId}"][data-layer-control="opacity"]`);
  assert.equal(await protectedOpacity.isDisabled(), true);
  const filtered = saved();
  await page.locator("#filterPreview").click();
  await page.locator("#filterApply").click();
  await filtered;
  assert.equal(operations.at(-1)?.kind, "filterApply");
  const created = saved();
  await page.locator("#addLayer").click();
  await created;
  assert.equal(operations.at(-1)?.kind, "layerCreate");
  const layerUndone = saved();
  await page.locator("#undo").click();
  await layerUndone;
  assert.equal(operations.at(-1)?.kind, "undo");
  const filterUndone = saved();
  await page.locator("#undo").click();
  await filterUndone;
  assert.equal(operations.at(-1)?.kind, "undo");
  const filterRedone = saved();
  await page.locator("#redo").click();
  await filterRedone;
  assert.equal(operations.at(-1)?.kind, "redo");
  const live = await context.newPage();
  await live.goto(new URL("/play/live/en", url).href);
  await live.getByRole("link", { name: "Robin" }).click();
  await live.waitForFunction(() => document.querySelector("canvas")?.width === 1);
  await live.close();
  await page.reload();
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>("#submit")?.disabled);
  await page.locator("#submit").click();
  await page.waitForURL("**/play/en");
  assert.equal(submitted, true);
  await context.clearCookies();
  await page.goto(new URL("/play/en", url).href);
  assert.equal(await page.locator('[name="name"]').inputValue(), "Robin");
  await page.getByRole("button", { name: "Forget nickname" }).click();
  assert.equal(await page.locator('[name="name"]').inputValue(), "");
  assert.equal(await page.evaluate(() => localStorage.getItem("jackbox.guestNickname")), null);
});
