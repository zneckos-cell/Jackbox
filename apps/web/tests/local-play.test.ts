import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { CommandEnvelope } from "@jackbox/types";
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
  let rejectedToken: string | undefined;
  let rejection = 403;
  const mockFetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    const token = new Headers(init?.headers).get("authorization");
    if (path === "/guest") return Response.json({ token: `guest${++guests}` });
    if (path.startsWith("/rooms/")) return Response.json(room);
    if (path !== "/commands") return new Response(null, { status: 404 });
    assert.ok(token);
    if (token === rejectedToken) return new Response(null, { status: rejection });
    const command = CommandEnvelope.parse(JSON.parse(String(init?.body))) as {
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
      async activity(valid: boolean) {
        return fetch(new URL("/play/api/activity", url), { method: "POST",
          headers: { cookie: cookie ?? "", "x-jackbox-csrf": valid ? csrf : "invalid" } });
      },
    };
  }
  try {
    const host = await browser();
    const guest = await browser();
    assert.equal((await host.post("create", { name: "Robin" })).status, 303);
    assert.equal((await guest.post("join", {name:"Sam",code:room.code,avatar:"invalid"})).status,400);
    assert.equal((await guest.post("join", { name: "Sam", code: room.code, avatar:"jocke" })).status, 303);
    const waiting = await host.refresh();
    assert.ok(waiting.includes('src="/avatars/jocke.png"'));
    assert.match(waiting, /value="start" aria-describedby="start-hint" disabled/);
    assert.match(waiting, /Spelare/);
    assert.match(waiting, /class="host-drawer-toggle"/);
    assert.doesNotMatch(await guest.refresh(), /class="host-drawer-toggle"/);
    assert.equal(waiting.match(/class="neon-card"/g)?.length, 2);
    assert.equal((await guest.post("avatar", { avatar: "bad" })).status, 400);
    assert.equal((await guest.post("avatar", { avatar: "dan", playerId: room.hostPlayerId })).status, 303);
    for (const client of [host, guest]) {
      const html = await client.refresh();
      assert.match(html, /robert.png">\s*<strong dir="auto">Robin/);
      assert.match(html, /dan.png">\s*<strong dir="auto">Sam/);
    }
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
    assert.equal((await guest.activity(false)).status, 403);
    assert.equal((await guest.activity(true)).status, 204);
    assert.equal(commands.at(-1), "activity");
    assert.equal((await guest.post("leave")).status, 303);
    assert.equal((await host.post("leave")).status, 303);
    assert.deepEqual(commands.slice(-2), ["leave", "leave"]);
    assert.match(await guest.refresh(), /value="create"/);
    assert.match(await host.refresh(), /value="create"/);
    rejectedToken = "Bearer guest1";
    const issued = guests;
    assert.equal((await host.post("create", { name: "Brave" })).status, 200);
    assert.equal(guests, issued);
    rejection = 401;
    assert.equal((await host.post("create", { name: "Brave" })).status, 303);
    assert.equal(guests, issued + 1);
    assert.match(await host.refresh(), /value="leave"/);
  } finally { server.close(); }
});

test("gateway rejects nonlocal API addresses", () => {
  assert.throws(() => new LocalGameGateway("https://example.com"));
});

test("blind relay shows private choices and ordered presentation controls", async () => {
  const room = roomFixture();
  const sessionId = randomUUID();
  const chainId = randomUUID();
  const imageRef = randomUUID();
  room.settings.gameKey = "drawing-relay";
  room.settings.relaySettings = { mode: "blind", describeMs: 30000, lockPrevious: true, finalVote: false };
  room.activeSessionSummary = { sessionId: sessionId as never, phaseKey: "promptSelect", phaseRevision: 1 };
  let reveal = false;
  const mockFetch: typeof fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === "/guest") return Response.json({ token: "guest" });
    if (path.startsWith("/rooms/")) return Response.json(room);
    if (path === "/commands") return Response.json({ room, playerId: room.hostPlayerId });
    if (path.startsWith("/sessions/")) return Response.json({
      schemaVersion: 1, roomId: room.roomId, sessionId, gameKey: "drawing-relay", phaseRevision: 1,
      serverTimeMs: Date.now(), clock: { paused: false, deadlineMs: Date.now() + 30000 }, ownPermissions: ["admin"],
      phase: reveal ? { phaseKey: "relayReveal", playback: { index: 0, playing: false }, presentation: { steps: [0, 1].map((step) => ({
        chainId, step, describerId: room.hostPlayerId, drawerId: room.hostPlayerId,
        instruction: step === 0 ? "Cat & dog" : null, before: null, after: imageRef,
      })) } } : { phaseKey: "promptSelect", selection: { kind: "choosing", options: ["a", "b", "c"].map((id) =>
        ({ id, sv: "Katt", en: "Cat", categories: ["easy"], adult: false })) },
        blindRelay: { round: 1, total: 2, submittedCount: 0, playerCount: 2, ownSubmitted: false } },
    });
    return new Response(null, { status: 404 });
  };
  const cookies = new LocalSessionCookie("s".repeat(32));
  const handler = localPlayHandler(new LocalGameGateway("http://127.0.0.1:3001", mockFetch), cookies);
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const cookie = cookies.header({ token: "guest", playerId: room.hostPlayerId, roomId: room.roomId,
    csrf: "a".repeat(64), touched: Date.now() }).split(";")[0] ?? "";
  try {
    const page = async () => (await fetch(`http://127.0.0.1:${address.port}/play/en`, { headers: { cookie } })).text();
    const choosing = await page();
    assert.match(choosing, /Choose your secret prompt/);
    assert.match(choosing, /Drawing round 1 \/ 2/);
    assert.equal((choosing.match(/value="game-prompt"/g) ?? []).length, 3);
    reveal = true;
    const presentation = await page();
    assert.match(presentation, /data-relay-presentation/);
    assert.equal((presentation.match(/data-relay-slide>/g) ?? []).length, 4);
    assert.match(presentation, /Cat &amp; dog/);
    assert.match(presentation, /data-slide-action="replay"/);
  } finally { server.close(); }
});

test("relay description is acknowledged and cannot be submitted again", async () => {
  const room = roomFixture();
  const sessionId = randomUUID();
  const chainId = randomUUID();
  room.activeSessionSummary = { sessionId: sessionId as never, phaseKey: "describe", phaseRevision: 1 };
  let sent = false;
  const mockFetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === "/guest") return Response.json({ token: "guest" });
    if (path.startsWith("/rooms/")) return Response.json(room);
    if (path.startsWith("/sessions/")) return Response.json({ schemaVersion: 1, roomId: room.roomId,
      sessionId, gameKey: "drawing-relay", phaseRevision: 1, serverTimeMs: Date.now(),
      clock: { paused: false, deadlineMs: Date.now() + 30000 }, ownPermissions: ["describe", "watch"],
      phase: { phaseKey: "describe", assignment: sent ? null : { chainId, previousImageRef: null } } });
    if (path === "/commands") {
      const command = CommandEnvelope.parse(JSON.parse(String(init?.body)));
      if (command.kind === "createRoom") return Response.json({ room, playerId: room.hostPlayerId });
      if (command.kind !== "describe" || sent) return new Response(null, { status: 409 });
      assert.equal(command.payload.instruction, "En katt");
      sent = true;
      return Response.json({ schemaVersion: 1, commandId: command.commandId, ok: true, latestRevision: 1 });
    }
    return new Response(null, { status: 404 });
  };
  const handler = localPlayHandler(new LocalGameGateway("http://127.0.0.1:3001", mockFetch));
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/play/sv`;
  try {
    const initial = await fetch(url);
    let cookie = initial.headers.get("set-cookie")?.split(";")[0] ?? "";
    const csrf = /name="csrf" value="([a-f0-9]+)"/.exec(await initial.text())?.[1];
    assert.ok(csrf);
    const post = async (fields: Record<string, string>) => {
      const response = await fetch(url, { method: "POST", redirect: "manual", headers: { cookie },
        body: new URLSearchParams({ csrf, ...fields }) });
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      return response;
    };
    assert.equal((await post({ action: "create", name: "Robin" })).status, 303);
    const page = async () => (await fetch(url, { headers: { cookie } })).text();
    assert.match(await page(), /name="instruction"/);
    assert.equal((await post({ action: "game-describe", revision: "1", value: chainId, instruction: "En katt" })).status, 303);
    assert.ok(sent);
    const confirmed = await page();
    assert.match(confirmed, /Beskrivningen är skickad/);
    assert.doesNotMatch(confirmed, /name="instruction"/);
  } finally { server.close(); }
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

test("gallery return is individual for players and spectators when the host reopens the lobby", async () => {
  const room = roomFixture();
  const sessionId = randomUUID();
  room.activeSessionSummary = { sessionId: sessionId as never, phaseKey: "gallery", phaseRevision: 4 };
  const commands: string[] = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    const token = new Headers(init?.headers).get("authorization");
    if (path.startsWith("/rooms/")) return Response.json(room);
    if (path.startsWith("/sessions/")) return Response.json({ schemaVersion: 1, roomId: room.roomId,
      sessionId, gameKey: "draw-and-vote", phaseRevision: 4, serverTimeMs: Date.now(),
      clock: { paused: false, deadlineMs: null }, ownPermissions: token === "Bearer host" && room.activeSessionSummary ? ["admin"] : [],
      phase: { phaseKey: "gallery", presentation: { page: 0, pageCount: 1, entries: [] } } });
    if (path === "/commands") {
      const command = CommandEnvelope.parse(JSON.parse(String(init?.body)));
      commands.push(command.kind);
      if (command.kind === "rematch") room.activeSessionSummary = null;
      return Response.json({ schemaVersion: 1, commandId: command.commandId, ok: true, latestRevision: 4 });
    }
    return new Response(null, { status: 404 });
  };
  const cookies = new LocalSessionCookie("s".repeat(32));
  const handler = localPlayHandler(new LocalGameGateway("http://127.0.0.1:3001", mockFetch), cookies);
  const server = createServer((req, res) => { void handler(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/play/sv`;
  function browser(token: string, playerId: string) {
    const csrf = "a".repeat(64);
    let cookie = cookies.header({ token, playerId, roomId: room.roomId, csrf, touched: Date.now() }).split(";")[0] ?? "";
    return async (returnToLobby = false) => {
      const response = await fetch(url, { ...(returnToLobby ? { method: "POST",
        body: new URLSearchParams({ csrf, action: "gallery-return", session: sessionId }) } : {}),
        headers: { cookie }, redirect: "manual" });
      cookie = response.headers.getSetCookie()[0]?.split(";")[0] ?? cookie;
      return { status: response.status, html: await response.text() };
    };
  }
  try {
    const host = browser("host", room.hostPlayerId);
    const player = browser("player", room.players[1]?.playerId ?? "");
    const spectator = browser("spectator", room.players[2]?.playerId ?? "");
    for (const client of [host, player, spectator]) assert.match((await client()).html, /gallery-return/);
    assert.equal((await spectator(true)).status, 303);
    assert.doesNotMatch((await spectator()).html, /gallery-return/);
    assert.equal((await host(true)).status, 303);
    assert.doesNotMatch((await host()).html, /gallery-return/);
    assert.match((await player()).html, /gallery-return/);
    assert.equal((await player(true)).status, 303);
    assert.doesNotMatch((await player()).html, /gallery-return/);
    assert.deepEqual(commands, ["rematch"]);
  } finally { server.close(); }
});

test("restart with a saved room recovers expired guests without replacing valid identities", async (t) => {
  const room = roomFixture();
  const cookies = new LocalSessionCookie("s".repeat(32));
  let status = 401;
  let issued = 0;
  let created = 0;
  const gateway = new LocalGameGateway("http://127.0.0.1:3001", async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === "/guest") {
      issued++;
      return Response.json({ token: "fresh" });
    }
    if (path === "/commands") {
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fresh");
      assert.equal(JSON.parse(String(init?.body)).kind, "createRoom");
      created++;
      return Response.json({ room, playerId: room.hostPlayerId });
    }
    assert.equal(path, `/rooms/${room.roomId}`);
    return new Response(null, { status });
  });
  const handler = localPlayHandler(gateway, cookies);
  const server = createServer((req, res) => { void handler(req, res); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/play/sv`;
  const old = { token: "old", roomId: room.roomId, playerId: room.hostPlayerId, csrf: "b".repeat(64), touched: Date.now() };
  async function load(accountId?: string) {
    const cookie = cookies.header(accountId ? { ...old, accountId } : old).split(";")[0] ?? "";
    const response = await fetch(url, { headers: { cookie } });
    const updated = response.headers.get("set-cookie")?.split(";")[0] ?? "";
    const html = await response.text();
    return { html, updated, session: cookies.decode(updated) };
  }
  const recovered = await load();
  assert.doesNotMatch(recovered.html, /<p role="alert"/);
  assert.equal(recovered.session?.roomId, undefined);
  assert.equal(recovered.session?.token, "fresh");
  const csrf = /name="csrf" value="([a-f0-9]+)"/.exec(recovered.html)?.[1];
  assert.ok(csrf && csrf !== old.csrf);
  const response = await fetch(url, { method: "POST", redirect: "manual", headers: { cookie: recovered.updated },
    body: new URLSearchParams({ csrf, action: "create", name: "Brave" }) });
  assert.equal(response.status, 303);
  assert.equal(created, 1);
  const accountId = randomUUID();
  assert.equal((await load(accountId)).session?.accountId, accountId);
  status = 403;
  const denied = await load();
  assert.equal(denied.session?.token, "old");
  assert.equal(denied.session?.roomId, undefined);
  status = 503;
  const unavailable = await load();
  assert.equal(unavailable.session?.roomId, room.roomId);
  assert.match(unavailable.html, /<p role="alert"/);
  assert.equal(issued, 1);
});
