import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "playwright-core";
import { roomFixture } from "@jackbox/types/testing";
import { startPreview } from "../src/preview.ts";

test("lobby reload preserves the guest and keyboard actions recover after an outage", async (t) => {
  const room = roomFixture();
  let issued = 0;
  let offline = false;
  let ready = false;
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += String(chunk);
    const body = raw ? JSON.parse(raw) : {};
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/guest") { issued++; return json({ token: "retained-guest" }); }
    if (req.headers.authorization !== "Bearer retained-guest") { res.writeHead(403).end(); return; }
    if (offline) { res.writeHead(503).end(); return; }
    if (req.url === "/commands") {
      if (body.kind === "createRoom") return json({ room, playerId: room.hostPlayerId });
      if (body.kind === "setReady") {
        ready = true;
        const host = room.players.find((player) => player.playerId === room.hostPlayerId);
        if (host) host.ready = true;
      }
      return json({ schemaVersion: 1, commandId: body.commandId, ok: true, latestRevision: 1 });
    }
    if (req.url?.startsWith("/rooms/")) return json(room);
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
  const invite = await page.locator("#invite-link").inputValue();
  await page.reload();
  assert.equal(await page.locator("#invite-link").inputValue(), invite);
  assert.equal(issued, 1);
  offline = true;
  await page.reload();
  await page.getByRole("alert").waitFor();
  offline = false;
  await page.reload();
  assert.equal(await page.locator("#invite-link").inputValue(), invite);
  const readyButton = page.getByRole("button", { name: "Ready", exact: true });
  await readyButton.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Not ready" }).waitFor();
  assert.equal(ready, true);
  assert.equal(issued, 1);
});
