import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import test from "node:test";
import { chromium } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

function pixelPng(rgb: number[]) {
  function chunk(name: string, data: Buffer) {
    const body = Buffer.concat([Buffer.from(name), data]);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const length = Buffer.alloc(4), checksum = Buffer.alloc(4);
    length.writeUInt32BE(data.length); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, body, checksum]);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0); header.writeUInt32BE(1, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, ...rgb]))), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

test("live polling clears stale images, recovers and stops on denied access", async (t) => {
  const room = roomFixture();
  const sessionId = randomUUID(), drawingId = randomUUID();
  const red = pixelPng([255, 0, 0]), green = pixelPng([0, 255, 0]), blue = pixelPng([0, 0, 255]);
  let reads = 0;
  let image = red;
  let denied = false;
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const body = raw ? JSON.parse(raw) : {};
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/guest") return json({ token: "live-guest" });
    if (req.headers.authorization !== "Bearer live-guest") { res.writeHead(403).end(); return; }
    const snapshot = { ...room, activeSessionSummary: { sessionId, phaseKey: "draw", phaseRevision: 1 } };
    if (req.url === "/commands" && body.kind === "createRoom") return json({ room: snapshot, playerId: room.hostPlayerId });
    if (req.url?.startsWith("/rooms/")) return json(snapshot);
    if (req.url?.startsWith("/sessions/")) return json({ schemaVersion: 1, roomId: room.roomId, sessionId,
      gameKey: "draw-and-vote", phaseRevision: 1, serverTimeMs: Date.now(),
      clock: { paused: false, deadlineMs: Date.now() + 180000 }, ownPermissions: [],
      phase: { phaseKey: "draw", drawingId, prompt: "Draw a tree" } });
    if (req.url === `/live/${sessionId}`) return json([{ drawingId, playerId: room.hostPlayerId, nickname: "Robin" }]);
    if (req.url === `/live/${sessionId}/${drawingId}`) {
      reads++;
      if (denied) { res.writeHead(403).end(); return; }
      // A brief outage followed by a single failure in a 25-request run.
      if (reads === 2 || reads === 3 || reads === 28) { res.writeHead(503).end(); return; }
      if (reads === 15) await new Promise((resolve) => setTimeout(resolve, 250));
      return json({ png: image, revision: reads });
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
  await page.goto(new URL(`/play/live/en/${drawingId}`, url).href);
  const pixel = (rgba: number[]) => page.waitForFunction((expected) => {
    const canvas = document.querySelector("canvas");
    const data = canvas?.getContext("2d")?.getImageData(0, 0, 1, 1).data;
    return expected.every((value, i) => value === data?.[i]);
  }, rgba, { timeout: 10000 });
  await pixel([255, 0, 0, 255]);
  image = green;
  await pixel([0, 0, 0, 0]);
  await pixel([0, 255, 0, 255]);
  image = blue;
  await page.waitForFunction(() => !!document.querySelector("#status")?.textContent, undefined, { timeout: 45000 });
  await pixel([0, 0, 0, 0]);
  await pixel([0, 0, 255, 255]);
  denied = true;
  await pixel([0, 0, 0, 0]);
  const stoppedAt = reads;
  await page.waitForTimeout(2300);
  assert.equal(reads, stoppedAt);
});
