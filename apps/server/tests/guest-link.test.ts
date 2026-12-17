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
import { createGuestLinks } from "../src/guest-links.ts";
import { createPlatform } from "../src/platform/index.ts";
import { RoomRepository, SessionRepository } from "../src/repository.ts";

test("guest history is transferred only with both verified credentials", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const client = { query, release() {}, on() {}, removeListener() {} };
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
    async signOut() {}, async signUp() {}, async resetPassword() {},
    async completeVerification() {}, async completePasswordReset() {},
  }), {
    async read(accountId) { return { accountId, locale: "sv", sound: true, drawingMode: "simple" }; },
    async write(accountId, changes) { return { accountId, ...changes }; },
  });
  const guestSigner = new GuestIdentity("a".repeat(32));
  const identity = new GameIdentity(guestSigner, service.ownsSession);
  const origin = "http://127.0.0.1:4173";
  const accounts = createAccountHttp(service, origin, { issueGameToken: (ref, id) => identity.issueAccount(ref, id) });
  const links = createGuestLinks(pool, identity);
  const server = createApi(identity, platform.handle, platform.view, platform.drawings, undefined,
    async (req, res) => await links.handle(req, res, service, origin) || await accounts(req, res), links.guard);
  try {
    await sessions.migrate();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const post = (path: string, value: unknown, cookie?: string, bearer?: string, requestOrigin = origin) =>
      fetch(`${base}${path}`, { method: "POST", headers: { origin: path.startsWith("/account/") ? requestOrigin : base, "content-type": "application/json",
        ...(cookie ? { cookie } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(value) });
    const login = async (email: string) => {
      const response = await post("/account/sign-in", { email, password: "test", remember: false });
      assert.equal(response.status, 200);
      const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
      assert.ok(cookie);
      return cookie;
    };
    const guest = async () => {
      const response = await post("/guest", {});
      assert.equal(response.status, 200);
      return (await response.json() as { token: string }).token;
    };
    const accountToken = async (cookie: string) => {
      const response = await post("/account/game-token", {}, cookie);
      assert.equal(response.status, 200);
      return (await response.json() as { token: string }).token;
    };
    const cookie = await login("alice@example.invalid");
    const otherCookie = await login("bob@example.invalid");
    const guestToken = await guest();
    const opponent = await guest();
    const command = async (kind: string, payload: object, bearer: string, extra = {}) => {
      const response = await post("/commands", { schemaVersion: 1, commandId: randomUUID(), kind, payload, ...extra },
        undefined, bearer);
      assert.equal(response.status, 200, kind);
      return response.json();
    };
    const created = await command("createRoom", { nickname: "Guest", settings: {
      ...roomFixture().settings, earlyFinish: true, roundsPolicy: "open",
    } }, guestToken) as { room: RoomSnapshot; playerId: string };
    await command("join", { code: created.room.code, nickname: "Opponent" }, opponent);
    const room = async (bearer: string) => {
      const response = await fetch(`${base}/rooms/${created.room.roomId}`, {
        headers: { authorization: `Bearer ${bearer}` },
      });
      assert.equal(response.status, 200);
      return await response.json() as RoomSnapshot;
    };
    for (const kind of ["setReady", "confirmStart"]) for (const bearer of [guestToken, opponent]) {
      const current = await room(bearer);
      await command(kind, kind === "setReady" ? { ready: true } : {}, bearer,
        { roomId: current.roomId, expectedLobbyRevision: current.lobbyRevision });
    }
    const active = await room(guestToken);
    const sessionId = active.activeSessionSummary?.sessionId;
    assert.ok(sessionId);
    const view = async (bearer: string) => {
      const response = await fetch(`${base}/sessions/${sessionId}`, { headers: { authorization: `Bearer ${bearer}` } });
      assert.equal(response.status, 200);
      return await response.json() as GameView;
    };
    const game = async (bearer: string, kind: string, payload: object) => {
      const current = await view(bearer);
      return command(kind, payload, bearer, { roomId: active.roomId, sessionId, expectedPhaseRevision: current.phaseRevision });
    };
    const players = [guestToken, opponent];
    const views = await Promise.all(players.map(view));
    const chooser = views.findIndex((v) => v.phase.phaseKey === "promptSelect" && v.phase.selection.kind === "choosing");
    const selection = views[chooser]?.phase;
    const chooserToken = players[chooser];
    assert.ok(chooserToken);
    if (selection?.phaseKey !== "promptSelect" || selection.selection.kind !== "choosing") throw Error("missingOptions");
    await game(chooserToken, "selectPrompt", { choice: { source: "catalog", promptId: selection.selection.options[0].id } });
    const drawings: string[] = [];
    for (const bearer of players) {
      const current = await view(bearer);
      if (current.phase.phaseKey !== "draw" || !current.phase.drawingId) throw Error("missingDrawing");
      const drawingId = current.phase.drawingId;
      drawings.push(drawingId);
      const response = await post(`/drawings/${drawingId}`, {
        sessionId, commandId: randomUUID(), expectedPhaseRevision: current.phaseRevision,
      }, undefined, bearer);
      assert.equal(response.status, 200);
    }
    const preview = (account: string, guestBearer: string, requestOrigin = origin) =>
      post("/account/guest-link/preview", {}, account, guestBearer, requestOrigin);
    const link = (account: string, guestBearer: string, manifest = "", confirm = true) =>
      post("/account/guest-link", { confirm, manifest }, account, guestBearer);
    assert.ok(!(await preview(cookie, guestToken)).ok, "active rooms must block linking");
    assert.ok(!(await preview(cookie, guestToken, "http://evil.invalid")).ok);
    assert.ok(!(await preview(cookie, guestSigner.issue(Date.now() - 86_400_001))).ok, "expired guest must be rejected");
    assert.ok(!(await preview(cookie, await accountToken(otherCookie))).ok, "account token cannot stand in for guest");
    assert.ok(!(await link(cookie, guestToken, "", false)).ok);
    for (let i = 0; i < players.length; i++) {
      const bearer = players[i], drawingId = drawings[i];
      assert.ok(bearer && drawingId);
      await game(bearer, "submitDrawing", { drawingId, expectedRevision: 0 });
    }
    for (let i = 0; i < players.length; i++) {
      const current = await view(guestToken);
      if (current.phase.phaseKey !== "voting") throw Error("missingVoting");
      for (const bearer of players) {
        const phase = (await view(bearer)).phase;
        if (phase.phaseKey === "voting" && phase.drawingId === current.phase.drawingId && phase.canVote)
          await game(bearer, "vote", { drawingId: current.phase.drawingId, rating: 8 });
      }
      for (const bearer of players) {
        const phase = (await view(bearer)).phase;
        if (phase.phaseKey === "voting" && phase.drawingId === current.phase.drawingId && phase.canReact)
          await game(bearer, "toggleReaction", { drawingId: current.phase.drawingId, type: "heart" });
      }
    }
    await game(guestToken, "finishSession", {});
    await game(guestToken, "advance", {});
    await game(guestToken, "advance", {});
    const gallery = (await view(guestToken)).phase;
    if (gallery.phaseKey !== "gallery" || !gallery.presentation) throw Error("missingGallery");
    const imageRef = gallery.presentation.entries[0]?.imageRef;
    assert.ok(imageRef);
    const image = (bearer: string) => fetch(`${base}/images/${imageRef}`, {
      headers: { authorization: `Bearer ${bearer}` },
    });
    const originalImage = await image(guestToken);
    assert.equal(originalImage.status, 200);
    const originalBytes = new Uint8Array(await originalImage.arrayBuffer());
    const galleryView = await view(guestToken);
    const lobbyBeforeRematch = await room(guestToken);
    await command("rematch", {}, guestToken, { roomId: active.roomId, sessionId,
      expectedPhaseRevision: galleryView.phaseRevision });
    assert.equal((await view(opponent)).phase.phaseKey, "gallery");
    assert.equal((await image(opponent)).status, 200);
    assert.equal((await fetch(`${base}/sessions/${sessionId}/gallery.zip`, {
      headers: { authorization: `Bearer ${opponent}` },
    })).status, 200);
    const outsider = await accountToken(otherCookie);
    assert.equal((await fetch(`${base}/sessions/${sessionId}`, {
      headers: { authorization: `Bearer ${outsider}` },
    })).status, 403);
    await game(opponent, "setGalleryQuery", { query: {
      sort: "prompt", direction: "asc", page: 0, filters: { prompt: "No matching prompt" },
    } });
    const filteredGallery = (await view(opponent)).phase;
    const hostGallery = (await view(guestToken)).phase;
    assert.ok(filteredGallery.phaseKey === "gallery" && filteredGallery.presentation?.entries.length === 0);
    assert.ok(hostGallery.phaseKey === "gallery" && (hostGallery.presentation?.entries.length ?? 0) > 0);
    assert.equal(lobbyBeforeRematch.activeSessionSummary?.sessionId, sessionId);
    const foreign = await accountToken(otherCookie);
    await command("join", { code: created.room.code, nickname: "Account already present" }, foreign);
    assert.ok(!(await preview(otherCookie, guestToken)).ok, "same-room identity collision must be rejected");
    const inspected = await preview(cookie, guestToken);
    assert.equal(inspected.status, 200);
    const counts = await inspected.json() as { rooms: number; drawings: number; manifest: string };
    assert.ok(counts.rooms >= 1 && counts.drawings >= 1);
    assert.ok(!(await link(cookie, guestToken, "invalid")).ok, "changed manifest must be rejected");
    // A storage failure after membership changes must roll back the entire transfer.
    await db.exec(`CREATE FUNCTION fail_history_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected test failure'; END $$;
      CREATE TRIGGER fail_history_insert BEFORE INSERT ON jb_account_history
      FOR EACH ROW EXECUTE FUNCTION fail_history_insert();`);
    assert.ok(!(await link(cookie, guestToken, counts.manifest)).ok);
    await room(guestToken);
    await db.exec("DROP TRIGGER fail_history_insert ON jb_account_history; DROP FUNCTION fail_history_insert();");
    const first = await link(cookie, guestToken, counts.manifest);
    assert.equal(first.status, 200);
    assert.equal((await link(cookie, guestToken, counts.manifest)).status, 200, "same-account retry is idempotent");
    const token = await accountToken(cookie);
    await room(token);
    const history = (path: string, account: string) => fetch(`${base}/account/history${path}`, { headers: { cookie: account } });
    const list = await history("", cookie);
    assert.equal(list.status, 200);
    const items = (await list.json() as { sessions: { sessionId: string }[] }).sessions;
    assert.ok(items.some((item) => item.sessionId === sessionId));
    const detail = await history(`/${sessionId}`, cookie);
    assert.equal(detail.status, 200);
    const data = await detail.json() as { drawings: { drawingId: string }[] };
    const ownDrawing = data.drawings[0]?.drawingId;
    assert.ok(ownDrawing);
    const transferredImage = await history(`/${sessionId}/images/${ownDrawing}`, cookie);
    assert.equal(transferredImage.status, 200);
    assert.deepEqual(new Uint8Array(await transferredImage.arrayBuffer()), originalBytes);
    const old = await fetch(`${base}/rooms/${active.roomId}`, { headers: { authorization: `Bearer ${guestToken}` } });
    assert.equal(old.status, 401);
    assert.equal((await image(foreign)).status, 403);
    assert.equal((await history(`/${sessionId}`, otherCookie)).status, 403);
    assert.equal((await history(`/${sessionId}/images/${ownDrawing}`, otherCookie)).status, 403);
    // The other account joined the rematch lobby independently and retains only its own access.
    const otherLobby = await fetch(`${base}/rooms/${active.roomId}`, { headers: { authorization: `Bearer ${foreign}` } });
    assert.equal(otherLobby.status, 200);
    assert.ok(!(await link(otherCookie, guestToken, counts.manifest)).ok);
  } finally { server.close(); await db.close(); }
});
