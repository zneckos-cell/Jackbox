import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { AccountId, type GameView, type RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import { createAccountHttp } from "../src/account-http.ts";
import { createAccountService } from "../src/account-service.ts";
import { createAccountSessionVault } from "../src/account-session-vault.ts";
import { createApi } from "../src/http.ts";
import { GameIdentity, GuestIdentity } from "../src/identity.ts";
import { createPlatform } from "../src/platform/index.ts";
import { RoomRepository, SessionRepository } from "../src/repository.ts";

test("account game access requires a live session and preserves room ownership", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const sessions = new SessionRepository(pool);
  const platform = createPlatform(pool, sessions, new RoomRepository(pool, sessions));
  const alice = AccountId.parse(randomUUID());
  const bob = AccountId.parse(randomUUID());
  const vault = createAccountSessionVault();
  const service = createAccountService(vault, (storage) => ({
    async startGuest() { throw Error("unused"); },
    async upgradeGuest() { throw Error("unused"); },
    async signIn(email) {
      const accountId = email === "alice@example.invalid" ? alice : bob;
      await storage.setItem("jackbox-local-auth", accountId);
      return { kind: "account", accountId };
    },
    async resumeSession() {
      const value = await storage.getItem("jackbox-local-auth");
      return value ? { kind: "account", accountId: AccountId.parse(value) } : null;
    },
    async signOut() {},
    async signUp() {},
    async resetPassword() {},
    async completeVerification() {},
    async completePasswordReset() {},
  }), {
    async read(accountId) { return { accountId, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(accountId, changes) { return { accountId, ...changes }; },
  });
  const guest = new GuestIdentity("a".repeat(32));
  const identity = new GameIdentity(guest, (ref, accountId) => {
    try { return vault.owner(ref) === accountId; } catch { return false; }
  });
  const origin = "http://127.0.0.1:4173";
  const accounts = createAccountHttp(service, origin, { issueGameToken: (ref, accountId) => identity.issueAccount(ref, accountId) });
  const server = createApi(identity, platform.handle, platform.view, platform.drawings, undefined, accounts);
  try {
    await sessions.migrate();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const post = (path: string, value: unknown, cookie?: string, bearer?: string, requestOrigin = origin) => fetch(`${base}${path}`, {
      method: "POST", headers: { origin: path.startsWith("/account/") ? requestOrigin : base, "content-type": "application/json",
        ...(cookie ? { cookie } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(value),
    });
    const login = async (email: string) => {
      const response = await post("/account/sign-in", { email, password: "test", remember: false });
      assert.equal(response.status, 200);
      const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
      assert.ok(cookie);
      return cookie;
    };
    const token = async (cookie: string) => {
      const response = await post("/account/game-token", {}, cookie);
      assert.equal(response.status, 200);
      const body = await response.json() as { token: string };
      assert.equal(typeof body.token, "string");
      return body.token;
    };
    assert.notEqual((await post("/account/game-token", {})).status, 200);
    const aliceCookie = await login("alice@example.invalid");
    assert.equal((await post("/account/game-token", {}, aliceCookie, undefined, "http://evil.invalid")).status, 403);
    const aliceToken = await token(aliceCookie);
    const bobCookie = await login("bob@example.invalid");
    const bobToken = await token(bobCookie);
    const command = (kind: string, payload: object) => ({ schemaVersion: 1, commandId: randomUUID(), kind, payload });
    const created = await post("/commands", command("createRoom", { nickname: "Alice",
      settings: { ...roomFixture().settings, earlyFinish: true, roundsPolicy: "open" } }), undefined, aliceToken);
    assert.equal(created.status, 200);
    const { room, playerId } = await created.json() as { room: { roomId: string; code: string }; playerId: string };
    const read = (bearer: string) => fetch(`${base}/rooms/${room.roomId}`, { headers: { authorization: `Bearer ${bearer}` } });
    assert.equal((await read(await token(await login("alice@example.invalid")))).status, 200);
    assert.equal((await read(bobToken)).status, 403);
    assert.equal((await read(`${aliceToken}tampered`)).status, 401);
    const send = async (value: object, bearer: string) => {
      const response = await post("/commands", { schemaVersion: 1, commandId: randomUUID(), ...value }, undefined, bearer);
      assert.equal(response.status, 200);
      return response.json();
    };
    const bobJoin = await send({ kind: "join", payload: { code: room.code, nickname: "Bob" } }, bobToken) as { playerId: string };
    assert.notEqual(bobJoin.playerId, playerId);
    assert.equal((await read(bobToken)).status, 200);
    const guestResponse = await post("/guest", {});
    assert.equal(guestResponse.status, 200);
    const guestToken = (await guestResponse.json() as { token: string }).token;
    assert.equal((await read(guestToken)).status, 403);
    const joined = await post("/commands", command("join", { code: room.code, nickname: "Guest" }), undefined, guestToken);
    assert.equal(joined.status, 200);
    assert.notEqual((await joined.json() as { playerId: string }).playerId, playerId);
    assert.equal((await read(guestToken)).status, 200);
    const lobby = async () => await (await read(aliceToken)).json() as RoomSnapshot;
    const lobbyCommand = async (bearer: string, kind: string, payload: object) => {
      const current = await lobby();
      return send({ kind, payload, roomId: current.roomId, expectedLobbyRevision: current.lobbyRevision }, bearer);
    };
    const players = [aliceToken, bobToken, guestToken];
    for (const bearer of players) await lobbyCommand(bearer, "setReady", { ready: true });
    for (const bearer of players) await lobbyCommand(bearer, "confirmStart", {});
    const active = await lobby();
    const sessionId = active.activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    const view = async (bearer: string) => {
      const response = await fetch(`${base}/sessions/${sessionId}`, { headers: { authorization: `Bearer ${bearer}` } });
      assert.equal(response.status, 200);
      return await response.json() as GameView;
    };
    const views = await Promise.all(players.map(view));
    const chooser = views.findIndex((v) => v.phase.phaseKey === "promptSelect" && v.phase.selection.kind === "choosing");
    assert.ok(chooser >= 0);
    const selection = views[chooser]?.phase;
    if (selection?.phaseKey !== "promptSelect" || selection.selection.kind !== "choosing") throw Error("missingOptions");
    const chooserToken = players[chooser];
    assert.ok(chooserToken);
    await send({ kind: "selectPrompt", payload: { choice: { source: "catalog", promptId: selection.selection.options[0].id } },
      roomId: active.roomId, sessionId, expectedPhaseRevision: views[chooser]?.phaseRevision }, chooserToken);
    const drawingViews = await Promise.all(players.map(view));
    for (const drawingView of drawingViews) {
      assert.equal(drawingView.phase.phaseKey, "draw");
      if (drawingView.phase.phaseKey !== "draw") throw Error("missingDrawing");
      assert.ok(drawingView.phase.drawingId);
    }
    const drawingIds = drawingViews.map((v) => v.phase.phaseKey === "draw" ? v.phase.drawingId : null);
    assert.equal(new Set(drawingIds).size, players.length);
    for (let index = 0; index < players.length; index++) {
      const drawingId = drawingIds[index];
      const bearer = players[index];
      const other = players[(index + 1) % players.length];
      const revision = drawingViews[index]?.phaseRevision;
      assert.ok(drawingId && bearer && other && revision !== undefined);
      const drawing: { sessionId: string; commandId: string; expectedPhaseRevision: number } =
        { sessionId, commandId: randomUUID(), expectedPhaseRevision: revision };
      assert.equal((await post(`/drawings/${drawingId}`, drawing, undefined, other)).status, 403, `foreign drawing ${index}`);
      assert.equal((await post(`/drawings/${drawingId}`, drawing, undefined, bearer)).status, 200);
    }
    const gameCommand = async (bearer: string, kind: string, payload: object) => {
      const current = await view(bearer);
      return send({ kind, payload, roomId: active.roomId, sessionId, expectedPhaseRevision: current.phaseRevision }, bearer);
    };
    for (let index = 0; index < players.length; index++) {
      const bearer = players[index];
      const drawingId = drawingIds[index];
      assert.ok(bearer && drawingId);
      await gameCommand(bearer, "submitDrawing", { drawingId, expectedRevision: 0 });
    }
    for (let index = 0; index < players.length; index++) {
      const currentViews = await Promise.all(players.map(view));
      const voting = currentViews.map((v) => v.phase);
      assert.ok(voting.every((phase) => phase.phaseKey === "voting"));
      const first = voting[0];
      if (first?.phaseKey !== "voting") throw Error("missingVoting");
      const voters = voting.flatMap((phase, i) => phase.phaseKey === "voting" && phase.canVote ? [players[i]] : []);
      assert.equal(voters.length, players.length - 1);
      for (const voter of voters) {
        assert.ok(voter);
        await gameCommand(voter, "vote", { drawingId: first.drawingId, rating: 8 });
      }
      for (const voter of voters) {
        assert.ok(voter);
        await gameCommand(voter, "toggleReaction", { drawingId: first.drawingId, type: "heart" });
      }
    }
    const round = (await view(aliceToken)).phase;
    if (round.phaseKey !== "roundResults") throw Error("missingRoundResults");
    assert.ok(round.presentation);
    assert.equal(round.presentation.entries.length, players.length);
    for (const entry of round.presentation.entries) assert.deepEqual(entry.score, { sum: 16, count: 2 });
    await gameCommand(aliceToken, "finishSession", {});
    for (const bearer of players) {
      const final = (await view(bearer)).phase;
      if (final.phaseKey !== "finalResults") throw Error("missingFinalResults");
      assert.ok(final.presentation);
      assert.equal(final.presentation.entries.length, players.length);
      for (const entry of final.presentation.entries) assert.equal(entry.points, 8);
    }
    assert.equal((await post("/account/sign-out", { scope: "local" }, aliceCookie)).status, 200);
    assert.equal((await read(aliceToken)).status, 401);
    assert.equal((await read(bobToken)).status, 200);
    assert.notEqual((await post("/account/game-token", {}, aliceCookie)).status, 200);
  } finally {
    server.close();
    await db.close();
  }
});
