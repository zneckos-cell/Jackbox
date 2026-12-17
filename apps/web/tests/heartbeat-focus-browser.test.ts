import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

test("heartbeat restores focus, announces outages and protects unfinished text", async (t) => {
  const room = roomFixture();
  const sessionId = randomUUID();
  let phase: "lobby" | "promptSelect" | "finalResults" = "lobby";
  let offline = false;
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const body = raw ? JSON.parse(raw) : {};
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/guest") return json({ token: "focus-guest" });
    if (req.headers.authorization !== "Bearer focus-guest") { res.writeHead(403).end(); return; }
    if (offline) { res.writeHead(503).end(); return; }
    const snapshot = { ...room, activeSessionSummary: phase === "lobby" ? null : { sessionId, phaseKey: phase, phaseRevision: 1 } };
    if (req.url === "/commands" && body.kind === "createRoom") return json({ room: snapshot, playerId: room.hostPlayerId });
    if (req.url?.startsWith("/rooms/")) return json(snapshot);
    if (req.url?.startsWith("/sessions/")) return json({ schemaVersion: 1, roomId: room.roomId, sessionId,
      gameKey: "draw-and-vote", phaseRevision: phase === "promptSelect" ? 1 : 2, serverTimeMs: Date.now(),
      clock: { paused: false, deadlineMs: null }, ownPermissions: [], phase: phase === "promptSelect" ? {
        phaseKey: phase, selection: { kind: "choosing", options: ["one", "two", "three"].map((id) =>
          ({ id, sv: id, en: id, categories: ["easy"], adult: false })) },
      } : { phaseKey: phase } });
    res.writeHead(404).end();
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const previous = process.env.JACKBOX_API_URL;
  process.env.JACKBOX_API_URL = `http://127.0.0.1:${address.port}`;
  t.after(() => {
    if (previous === undefined) delete process.env.JACKBOX_API_URL; else process.env.JACKBOX_API_URL = previous;
    api.close();
  });
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL("/play/en", url).href);
  await page.locator('[name="name"]').fill("Robin");
  await page.getByRole("button", { name: "Create room" }).click();
  await page.locator("#invite-link").waitFor();
  await page.getByRole("button", { name: "Ready", exact: true }).focus();
  offline = true;
  await page.getByText("The connection to the game server was lost.").waitFor({ timeout: 10000 });
  offline = false;
  await page.getByText("The connection to the game server has been restored.").waitFor({ timeout: 10000 });
  assert.equal(await page.getByRole("button", { name: "Ready", exact: true }).evaluate((el) => document.activeElement === el), true);
  room.lobbyRevision++;
  await page.waitForFunction(() => document.activeElement?.textContent === "Ready" &&
    performance.getEntriesByType("navigation")[0] instanceof PerformanceNavigationTiming &&
    (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).type === "reload", undefined, { timeout: 10000 });
  phase = "promptSelect";
  await page.locator("#game-phase").getByText("Choose your prompt").waitFor({ timeout: 10000 });
  assert.equal(await page.locator("#game-phase").evaluate((el) => document.activeElement === el), true);
  assert.equal(await page.locator(".motifs button").count(), 3);
  assert.equal(await page.locator(".motifs img, .motifs svg").count(), 0);
  assert.ok(await page.locator(".phase-players img").count());
  const custom = page.locator('input[name="value"][maxlength="200"]');
  await custom.fill("A secret unfinished prompt");
  phase = "finalResults";
  await page.getByText("The game phase has changed. Reload to view the new phase.").waitFor({ timeout: 10000 });
  assert.equal(await custom.inputValue(), "A secret unfinished prompt");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Reload page" }).click();
  assert.equal(await custom.inputValue(), "A secret unfinished prompt");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reload page" }).click();
  await page.locator("#game-phase").getByText("Final results").waitFor();
});
