import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { roomFixture } from "@jackbox/types/testing";
import { LocalGameGateway } from "../src/local-game-gateway.ts";
import { localPlayHandler } from "../src/local-play.ts";
import { LocalSessionCookie } from "../src/local-session-cookie.ts";

test("encrypted session survives a new web instance and rejects tampering or expiry", () => {
  const secret = "s".repeat(32);
  const state = { token: "private-token", csrf: "a".repeat(64), touched: 1000 };
  const cookie = new LocalSessionCookie(secret).header(state).split(";")[0];
  assert.ok(cookie);
  assert.ok(!cookie.includes(state.token));
  assert.deepEqual(new LocalSessionCookie(secret).decode(cookie, 1001), state);
  assert.equal(new LocalSessionCookie("x".repeat(32)).decode(cookie, 1001), null);
  const index = Math.floor(cookie.length / 2);
  const changed = cookie.slice(0, index) + (cookie[index] === "a" ? "b" : "a") + cookie.slice(index + 1);
  assert.equal(new LocalSessionCookie(secret).decode(changed, 1001), null);
  assert.equal(new LocalSessionCookie(secret).decode(cookie, 86_401_000), null);
  assert.throws(() => new LocalSessionCookie("short"));
});

test("local web flow keeps separate guest identities through create join ready start and refresh", async () => {
  const room = roomFixture();
  const second = room.players[1];
  assert.ok(second);
  room.players = [room.players[0]].filter((p) => p !== undefined);
  let guests = 0;
  const commands: string[] = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    const token = new Headers(init?.headers).get("authorization");
    if (path === "/guest") return Response.json({ token: `guest${++guests}` });
    if (path.startsWith("/rooms/")) return Response.json(room);
    if (path !== "/commands") return new Response(null, { status: 404 });
    assert.ok(token);
    const command = JSON.parse(String(init?.body)) as {
      kind: string; payload: { ready?: boolean }; commandId: string;
    };
    commands.push(command.kind);
    if (command.kind === "createRoom") return Response.json({ room, playerId: room.hostPlayerId });
    if (command.kind === "join") {
      room.players.push(second);
      room.lobbyRevision++;
      return Response.json({ room, playerId: second.playerId });
    }
    const player = token.endsWith("1") ? room.players[0] : room.players[1];
    assert.ok(player);
    if (command.kind === "setReady") player.ready = !!command.payload.ready;
    if (command.kind === "confirmStart") player.startConfirmed = true;
    room.lobbyRevision++;
    return Response.json({ schemaVersion: 1, commandId: command.commandId, ok: true, latestRevision: room.lobbyRevision });
  };
  const handler = localPlayHandler(new LocalGameGateway("http://127.0.0.1:3001", mockFetch));
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/play/sv`;
  async function browser() {
    const page = await fetch(url);
    let cookie = page.headers.get("set-cookie")?.split(";")[0];
    const html = await page.text();
    const csrf = /name="csrf" value="([a-f0-9]+)"/.exec(html)?.[1];
    assert.ok(cookie && csrf);
    return {
      async post(action: string, extra: Record<string, string> = {}) {
        const response = await fetch(url, { method: "POST", redirect: "manual", headers: { cookie: cookie ?? "" },
          body: new URLSearchParams({ csrf, action, ...extra }) });
        cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
        return response;
      },
      async refresh() { return (await fetch(url, { headers: { cookie: cookie ?? "" } })).text(); },
    };
  }
  try {
    const host = await browser();
    const guest = await browser();
    assert.equal((await host.post("create", { name: "Robin" })).status, 303);
    assert.equal((await guest.post("join", { name: "Sam", code: room.code })).status, 303);
    const waiting = await host.refresh();
    assert.match(waiting, /value="start" aria-describedby="start-hint" disabled/);
    assert.match(waiting, /Spelare/);
    await host.post("ready");
    await guest.post("ready");
    assert.match(await host.refresh(), /value="start" aria-describedby="start-hint">/);
    await host.post("start");
    await guest.post("start");
    assert.deepEqual(commands, ["createRoom", "join", "setReady", "setReady", "confirmStart", "confirmStart"]);
    assert.match(await host.refresh(), /Sam/);
    assert.match(await guest.refresh(), /Robin/);
    assert.equal(guests, 2);
    assert.ok(room.players.every((p) => p.ready && p.startConfirmed));
    const beforeInvite = [...commands];
    const invite = await fetch(`${url}?code=${room.code.toLowerCase()}`);
    const inviteHtml = await invite.text();
    assert.ok(inviteHtml.includes(`name="code" maxlength="6" autocomplete="off" value="${room.code}"`));
    assert.equal(invite.headers.get("referrer-policy"), "same-origin");
    assert.deepEqual(commands, beforeInvite);
    const invalidInvite = await (await fetch(`${url}?code=%22%3E%3Cscript%3E`)).text();
    assert.ok(!invalidInvite.includes('<script>'));
    assert.equal((await fetch(`${url}?code=${room.code}`, { method: "POST" })).status, 405);
  } finally { server.close(); }
});

test("gateway rejects nonlocal API addresses", () => {
  assert.throws(() => new LocalGameGateway("https://example.com"));
});

test("gallery controls send validated queries and downloads require a session", async () => {
  const room = roomFixture();
  const sessionId = randomUUID();
  room.activeSessionSummary = { sessionId: sessionId as never, phaseKey: "gallery", phaseRevision: 4 };
  let command: { kind: string; payload: unknown } | undefined;
  const mockFetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === "/guest") return Response.json({ token: "guest" });
    if (path.startsWith("/rooms/")) return Response.json(room);
    if (path.startsWith("/sessions/") && path.endsWith("/gallery.zip"))
      return new Response(new Uint8Array([0x50, 0x4b]), { headers: { "content-type": "application/zip", "content-length": "2" } });
    if (path.startsWith("/sessions/")) return Response.json({
      schemaVersion: 1, roomId: room.roomId, sessionId, gameKey: "draw-and-vote", phaseRevision: 4,
      serverTimeMs: Date.now(), clock: { paused: false, deadlineMs: null }, ownPermissions: ["admin"],
      phase: { phaseKey: "gallery", presentation: { page: 0, pageCount: 1, entries: [] } },
    });
    if (path === "/commands") {
      const input = JSON.parse(String(init?.body)) as { kind: string; payload: unknown; commandId: string };
      if (input.kind === "createRoom") return Response.json({ room, playerId: room.hostPlayerId });
      command = input;
      return Response.json({ schemaVersion: 1, commandId: input.commandId, ok: true, latestRevision: 4 });
    }
    return new Response(null, { status: 404 });
  };
  const handler = localPlayHandler(new LocalGameGateway("http://127.0.0.1:3001", mockFetch));
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(`${base}/play/api/gallery.zip`)).status, 403);
    const initial = await fetch(`${base}/play/en`);
    let cookie = initial.headers.get("set-cookie")?.split(";")[0];
    const csrf = /name="csrf" value="([a-f0-9]+)"/.exec(await initial.text())?.[1];
    assert.ok(cookie && csrf);
    const post = async (fields: Record<string, string>) => {
      const response = await fetch(`${base}/play/en`, {
        method: "POST", redirect: "manual", headers: { cookie: cookie ?? "" }, body: new URLSearchParams({ csrf, ...fields }),
      });
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      return response;
    };
    assert.equal((await post({ action: "create", name: "Robin" })).status, 303);
    const page = await (await fetch(`${base}/play/en`, { headers: { cookie: cookie ?? "" } })).text();
    assert.match(page, /gallery.zip/);
    assert.match(page, /name="sort"/);
    assert.equal((await post({ action: "game-query", revision: "4", sort: "creator", direction: "asc", prompt: "Tree" })).status, 303);
    assert.equal(command?.kind, "setGalleryQuery");
    assert.deepEqual(command?.payload, { query: { sort: "creator", direction: "asc", page: 0, filters: { prompt: "Tree" } } });
    const zip = await fetch(`${base}/play/api/gallery.zip`, { headers: { cookie: cookie ?? "" } });
    assert.equal(zip.status, 200);
    assert.equal(zip.headers.get("content-type"), "application/zip");
  } finally { server.close(); }
});
