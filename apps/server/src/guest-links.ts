import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";
import { defaultGalleryQuery } from "@jackbox/types";
import type { GameIdentity } from "./identity.ts";
import type { createAccountService } from "./account-service.ts";
import { ServerConflict, ServerDenied, SessionRepository, StoredState, type RoomState } from "./repository.ts";
import { pack, projectGame, unpack } from "./platform/game.ts";
import type { LobbyState } from "./platform/lobby.ts";

type Service = ReturnType<typeof createAccountService>;
const uuid = z.string().uuid();
const finished = (phase: string) => phase === "finalResults" || phase === "gallery";
function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store",
    "x-content-type-options": "nosniff" }).end(JSON.stringify(body));
}
function accountRef(req: IncomingMessage) {
  const refs = (req.headers.cookie ?? "").split(";").map((s) => s.trim()).filter((s) => s.startsWith("jb-account="));
  const ref = refs.length === 1 ? refs[0]?.slice(11) : null;
  return ref && /^[A-Za-z0-9_-]{43}$/.test(ref) ? ref : null;
}
async function input(req: IncomingMessage) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) throw new SyntaxError();
  let raw = "";
  for await (const chunk of req) {
    raw += String(chunk);
    if (Buffer.byteLength(raw) > 1024) throw new RangeError();
  }
  return JSON.parse(raw) as unknown;
}

// Writes check the guest again under a transaction lock on their own connection.
export function createGuestLinks(pool: Pool, identity: GameIdentity) {
  async function guard(req: IncomingMessage, res: ServerResponse, work: () => Promise<void>) {
    const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : "";
    const subject = bearer ? identity.verify(bearer) : null;
    if (!subject || subject.startsWith("account:")) return work();
    const link = await pool.query("SELECT account_id FROM jb_guest_links WHERE guest_id=$1", [subject]);
    const retry = req.method === "POST" && req.url === "/account/guest-link";
    if (link.rowCount && !retry) { reply(res, 401, { error: "denied" }); return; }
    await work();
  }

  async function transfer(guest: string, account: string, stillAuthorized: () => boolean, manifest?: string) {
    const commit = manifest !== undefined;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`jb_guest_write:${guest}`]);
      const prior = (await client.query<{ account_id: string; manifest: string }>(
        "SELECT account_id,manifest FROM jb_guest_links WHERE guest_id=$1", [guest])).rows[0];
      if (prior) {
        if (prior.account_id !== account) throw new ServerDenied("denied");
        if (!commit || prior.manifest !== manifest) throw new ServerConflict("stalePreview");
        if (!stillAuthorized()) throw new ServerDenied("denied");
        await client.query("COMMIT");
        return { linked: true };
      }
      // Receipts are server-written and preserve the original player ID after a rematch or kick.
      const receipts = (await client.query<{ room_id: string; player_id: string | null }>(
        "SELECT room_id,result->>'playerId' AS player_id FROM jb_room_receipts WHERE actor_id=$1 ORDER BY room_id",
        [guest])).rows;
      const byRoom = new Map<string, string>();
      for (const receipt of receipts) {
        if (!receipt.player_id || !uuid.safeParse(receipt.player_id).success) continue;
        const previous = byRoom.get(receipt.room_id);
        if (previous && previous !== receipt.player_id) throw new ServerConflict("ambiguousHistory");
        byRoom.set(receipt.room_id, receipt.player_id);
      }
      const rooms = [...byRoom.keys()].sort();
      if (rooms.length > 200) throw new ServerConflict("historyTooLarge");
      const currentRooms: { roomCode: string }[] = [];
      const roomManifest: { id: string; present: boolean; revision: number }[] = [];
      const history: { session: string; player: string; roomCode: string; drawings: string[] }[] = [];
      for (const roomId of rooms) {
        const row = (await client.query<{ state: RoomState }>(
          "SELECT state FROM jb_rooms WHERE id=$1 FOR UPDATE", [roomId])).rows[0];
        if (!row) throw new ServerConflict("missingRoom");
        const lobby = row.state.data as LobbyState;
        const members = lobby.members;
        if (members.some((m) => m.subject === `account:${account}`)) throw new ServerConflict("accountInRoom");
        const accountReceipt = await client.query(
          "SELECT 1 FROM jb_room_receipts WHERE room_id=$1 AND actor_id=$2 LIMIT 1", [roomId, `account:${account}`]);
        if (accountReceipt.rowCount) throw new ServerConflict("accountInRoom");
        const present = members.some((m) => m.subject === guest);
        if (present) currentRooms.push({ roomCode: row.state.code });
        roomManifest.push({ id: roomId, present, revision: lobby.room.lobbyRevision });
        if (members.some((m) => m.subject === guest && m.playerId !== byRoom.get(roomId)))
          throw new ServerConflict("ambiguousHistory");
        const summary = lobby.room.activeSessionSummary;
        const rows = (await client.query<{ id: string; state: unknown }>(
          "SELECT id,state FROM jb_sessions WHERE state->'data'->'platform'->>'roomId'=$1 ORDER BY id FOR UPDATE",
          [roomId])).rows;
        for (const session of rows) {
          const state = StoredState.parse(session.state);
          const data = unpack(state);
          if (present && summary?.sessionId === session.id && !finished(state.phaseKey))
            throw new ServerConflict("activeRoom");
          const player = byRoom.get(roomId);
          if (!player || !data.lobby.room.players.some((p) => p.playerId === player))
            throw new ServerConflict("ambiguousHistory");
          if (!finished(state.phaseKey)) throw new ServerConflict("activeRoom");
          const drawings = (await client.query<{ drawing_id: string }>(
            "SELECT drawing_id FROM jb_drawings WHERE session_id=$1 AND owner_id=$2 AND frozen_ref IS NOT NULL ORDER BY drawing_id",
            [session.id, player])).rows.map((d) => d.drawing_id);
          history.push({ session: session.id, player, roomCode: row.state.code, drawings });
          if (history.length > 200) throw new ServerConflict("historyTooLarge");
        }
        if (present && commit) {
          const subject = `account:${account}`;
          const updated = structuredClone(lobby);
          for (const member of updated.members) if (member.subject === guest) member.subject = subject;
          updated.room.lobbyRevision++;
          await client.query("UPDATE jb_rooms SET state=$2,revision=revision+1 WHERE id=$1",
            [roomId, { ...row.state, data: updated }]);
          await client.query("UPDATE jb_presence SET subject=$3 WHERE room_id=$1 AND subject=$2",
            [roomId, guest, subject]);
          if (summary) {
            const sessions = new SessionRepository(pool);
            await sessions.updateMembership(client, summary.sessionId, (state) => {
              if (!finished(state.phaseKey)) throw new ServerConflict("activeRoom");
              const data = unpack(state);
              if (data.lobby.members.some((m) => m.subject === subject)) throw new ServerConflict("accountInRoom");
              return pack({ ...data, lobby: { ...data.lobby, members: data.lobby.members.map((m) =>
                m.subject === guest ? { ...m, subject } : m) } });
            });
          }
        }
      }
      if (!history.length) throw new ServerConflict("noHistory");
      const digest = createHash("sha256").update(JSON.stringify({ guest, account, rooms: roomManifest, history })).digest("hex");
      if (commit && manifest !== digest) throw new ServerConflict("stalePreview");
      if (commit) {
        await client.query("INSERT INTO jb_guest_links(guest_id,account_id,manifest,linked_at_ms) VALUES($1,$2,$3,$4)",
          [guest, account, digest, Date.now()]);
        for (const item of history) {
          const existing = (await client.query<{ player_id: string }>(
            "SELECT player_id FROM jb_account_history WHERE account_id=$1 AND session_id=$2", [account, item.session])).rows[0];
          if (existing && existing.player_id !== item.player) throw new ServerConflict("accountInRoom");
          await client.query("INSERT INTO jb_account_history(account_id,session_id,player_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
            [account, item.session, item.player]);
        }
      }
      if (!stillAuthorized()) throw new ServerDenied("denied");
      await client.query("COMMIT");
      return commit ? { linked: true } : { rooms: rooms.length, currentRooms,
        drawings: history.reduce((n, item) => n + item.drawings.length, 0), manifest: digest,
        sessions: history.map((item) => ({ sessionId: item.session, roomCode: item.roomCode, drawings: item.drawings.length })) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async function handle(req: IncomingMessage, res: ServerResponse, service: Service, origin: string) {
    const path = req.url ?? "";
    const link = path === "/account/guest-link" || path === "/account/guest-link/preview";
    const history = /^\/account\/history(?:\/([0-9a-f-]{36})(?:\/images\/([0-9a-f-]{36}))?)?$/.exec(path);
    if (!link && !history) return false;
    try {
      if ((link && (req.method !== "POST" || req.headers.origin !== origin)) ||
        (history && (req.method !== "GET" || (req.headers.origin && req.headers.origin !== origin)))) {
        reply(res, 403, { error: "denied" }); return true;
      }
      const ref = accountRef(req);
      if (!ref) throw new ServerDenied("denied");
      let account: ReturnType<Service["sessionOwner"]>;
      try { account = link ? (await service.resume(ref)).accountId : service.sessionOwner(ref); }
      catch { throw new ServerDenied("denied"); }
      if (link) {
        const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : "";
        const guest = identity.verify(bearer);
        if (!guest || guest.startsWith("account:") || !uuid.safeParse(guest).success) throw new ServerDenied("denied");
        const commit = path === "/account/guest-link";
        const body = await input(req);
        const confirmation = commit ? z.strictObject({ confirm: z.literal(true), manifest: z.string().regex(/^[a-f0-9]{64}$/) }).parse(body) : null;
        if (!commit) z.strictObject({}).parse(body);
        reply(res, 200, await transfer(guest, account, () => service.ownsSession(ref, account), confirmation?.manifest)); return true;
      }
      const sessionId = history?.[1];
      const imageId = history?.[2];
      if (!sessionId) {
        const rows = await pool.query<{ sessionId: string; roomId: string; phaseKey: string }>(
          `SELECT s.id AS "sessionId",s.state->'data'->'platform'->>'roomId' AS "roomId",
           s.state->>'phaseKey' AS "phaseKey" FROM jb_account_history h JOIN jb_sessions s ON s.id=h.session_id
           WHERE h.account_id=$1 ORDER BY s.id`, [account]);
        reply(res, 200, { sessions: rows.rows }); return true;
      }
      uuid.parse(sessionId);
      const row = (await pool.query<{ state: unknown; player_id: string }>(
        "SELECT s.state,h.player_id FROM jb_account_history h JOIN jb_sessions s ON s.id=h.session_id WHERE h.account_id=$1 AND h.session_id=$2",
        [account, sessionId])).rows[0];
      if (!row) throw new ServerDenied("denied");
      const state = StoredState.parse(row.state);
      if (!finished(state.phaseKey)) throw new ServerDenied("denied");
      if (imageId) {
        uuid.parse(imageId);
        const image = (await pool.query<{ png: Uint8Array }>(
          "SELECT png FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2 AND owner_id=$3 AND frozen_ref IS NOT NULL",
          [sessionId, imageId, row.player_id])).rows[0]?.png;
        if (!image) throw new ServerDenied("denied");
        res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(image);
        return true;
      }
      const data = structuredClone(unpack(state));
      const player = data.lobby.room.players.find((p) => p.playerId === row.player_id);
      if (!player) throw new ServerDenied("denied");
      player.connected = true;
      const subject = `account:${account}`;
      data.lobby.members = [{ subject, playerId: player.playerId }];
      const drawings = await pool.query<{ drawingId: string; imageRef: string }>(
        `SELECT drawing_id AS "drawingId",frozen_ref->>'finalImageRef' AS "imageRef" FROM jb_drawings
         WHERE session_id=$1 AND owner_id=$2 AND frozen_ref IS NOT NULL ORDER BY drawing_id`,
        [sessionId, row.player_id]);
      const view = projectGame(data, subject, Date.now());
      view.ownPermissions = [];
      const gallery = structuredClone(data);
      gallery.game.phase.phaseKey = "gallery";
      if (!("version" in gallery.game)) gallery.game.galleryQuery = defaultGalleryQuery;
      else gallery.game.galleryViews = {};
      const metadata = new Map<string, { prompt: string; score: { sum: number; count: number } | null }>();
      for (let page = 0; ; page++) {
        if (!("version" in gallery.game)) gallery.game.galleryPage = page;
        const phase = projectGame(gallery, subject, Date.now()).phase;
        if (phase.phaseKey !== "gallery" || !phase.presentation) break;
        for (const entry of phase.presentation.entries)
          metadata.set(entry.imageRef, { prompt: entry.prompt, score: entry.score });
        if (page + 1 >= phase.presentation.pageCount) break;
      }
      reply(res, 200, { view, drawings: drawings.rows.map(({ drawingId, imageRef }) =>
        ({ drawingId, ...metadata.get(imageRef) })) }); return true;
    } catch (error) {
      reply(res, error instanceof ServerDenied ? 403 : error instanceof ServerConflict ? 409 :
        error instanceof SyntaxError || error instanceof z.ZodError || error instanceof RangeError ? 400 : 503,
      { error: "unavailable" });
      return true;
    }
  }
  return { guard, handle };
}
