import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

test("guest sound controls enable the countdown cue and remember volume", async (t) => {
  const room = roomFixture();
  const sessionId = randomUUID();
  room.activeSessionSummary = { sessionId: sessionId as never, phaseKey: "draw", phaseRevision: 1 };
  let deadline = 0;
  const api = createServer(async (req, res) => {
    for await (const _chunk of req) { /* Consume request body. */ }
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/guest") return json({ token: "test-token" });
    if (req.headers.authorization !== "Bearer test-token") { res.writeHead(401).end(); return; }
    if (req.url === "/commands") return json({ room, playerId: room.hostPlayerId });
    if (req.url?.startsWith("/rooms/")) return json(room);
    if (req.url?.startsWith("/sessions/")) {
      deadline ||= Date.now() + 15_000;
      return json({ schemaVersion: 1, roomId: room.roomId, sessionId, gameKey: "draw-and-vote", phaseRevision: 1,
        serverTimeMs: Date.now(), clock: { paused: false, deadlineMs: deadline },
        ownPermissions: [], phase: { phaseKey: "draw", drawingId: null, prompt: "Tree" } });
    }
    res.writeHead(404).end();
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const previous = process.env.JACKBOX_API_URL;
  process.env.JACKBOX_API_URL = `http://127.0.0.1:${address.port}`;
  t.after(() => {
    if (previous === undefined) delete process.env.JACKBOX_API_URL;
    else process.env.JACKBOX_API_URL = previous;
    api.close();
  });
  const { server, url } = await startPreview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : "chrome", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.addInitScript(() => {
    class TestAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      createOscillator() {
        return { type: "sine", frequency: { value: 0 }, connect() {}, disconnect() {},
          start() {
            sessionStorage.setItem("test-audio-count", String(Number(sessionStorage.getItem("test-audio-count") ?? 0) + 1));
            if (this.frequency.value === 523) sessionStorage.setItem("test-warning", "yes");
          },
          stop() {}, onended: null };
      }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
      async resume() {}
      async close() {}
    }
    Object.defineProperty(window, "AudioContext", { value: TestAudioContext });
  });
  const page = await context.newPage();
  await page.goto(new URL("/play/en", url).href);
  await page.locator('[name="name"]').fill("Robin");
  await page.getByRole("button", { name: "Create room" }).click();
  const enabled = page.locator("#sound-enabled");
  const volume = page.locator("#sound-volume");
  await enabled.waitFor();
  assert.equal(await enabled.isChecked(), false);
  await enabled.check();
  await volume.fill("65");
  assert.equal(await page.evaluate(() => localStorage.getItem("jackbox-sound-volume")), "65");
  await page.waitForFunction(() => sessionStorage.getItem("test-warning") === "yes");
  const beforeReload = await page.evaluate(() => sessionStorage.getItem("test-audio-count"));
  await page.reload();
  await enabled.waitFor();
  assert.equal(await enabled.isChecked(), true);
  assert.equal(await page.evaluate(() => sessionStorage.getItem("test-audio-count")), beforeReload);
  await enabled.uncheck();
  const count = await page.evaluate(() => sessionStorage.getItem("test-audio-count"));
  await page.reload();
  await enabled.waitFor();
  assert.equal(await enabled.isChecked(), false);
  assert.equal(await volume.inputValue(), "65");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("test-audio-count")), count);
});
