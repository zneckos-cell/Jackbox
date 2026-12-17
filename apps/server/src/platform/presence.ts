import type { Pool, PoolClient } from "pg";
import { authorizeGuestWrite, ServerDenied, type RoomState, type SessionRepository } from "../repository.ts";
import { pack, unpack } from "./game.ts";
import { disconnectLobby, joinLobby, type LobbyState } from "./lobby.ts";

const OFFLINE_MS = 10_000;
const HOST_GRACE_MS = 30_000;
const AFK_MS = 120_000;
type PresenceRow = { subject: string; last_seen_ms: string | number; next_check_ms: string | number | null;
  last_input_ms: string | number | null };

// All paths acquire the room lock before touching presence or the active session.
export class PresenceService {
  private readonly pool: Pool;
  private readonly sessions: SessionRepository;
  constructor(pool: Pool, sessions: SessionRepository) { this.pool = pool; this.sessions = sessions; }

  private async transaction<T>(work: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }
  private async now(client: PoolClient) {
    const result = await client.query<{ ms: string }>(
      "SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS ms",
    );
    return Number(result.rows[0]?.ms);
  }
  private async lockRoom(client: PoolClient, id: string) {
    return (await client.query<{ state: RoomState }>("SELECT state FROM jb_rooms WHERE id=$1 FOR UPDATE", [id])).rows[0]?.state;
  }
  private async clean(client: PoolClient, id: string, lobby: LobbyState) {
    const rows = (await client.query<PresenceRow>("SELECT subject,last_seen_ms,next_check_ms,last_input_ms FROM jb_presence WHERE room_id=$1", [id])).rows;
    const members = new Set(lobby.members.map((m) => m.subject));
    for (const row of rows) if (!members.has(row.subject))
      await client.query("DELETE FROM jb_presence WHERE room_id=$1 AND subject=$2", [id, row.subject]);
    return rows.filter((row) => members.has(row.subject));
  }
  private async save(client: PoolClient, room: RoomState, lobby: LobbyState) {
    const updated = { ...room, data: lobby };
    await client.query("UPDATE jb_rooms SET state=$2,revision=revision+1 WHERE id=$1", [room.roomId, updated]);
    const sessionId = lobby.room.activeSessionSummary?.sessionId;
    if (sessionId) await this.sessions.updateMembership(client, sessionId, (state) => {
      const data = unpack(state);
      if (data.roomId !== room.roomId) throw new ServerDenied("denied");
      return pack({ ...data, lobby });
    });
  }
  private async elect(client: PoolClient, id: string, lobby: LobbyState, rows: PresenceRow[], now: number) {
    const host = lobby.room.players.find((p) => p.isHost);
    if (!host || host.connected) return lobby;
    const member = lobby.members.find((m) => m.playerId === host.playerId);
    const presence = rows.find((r) => r.subject === member?.subject);
    if (!presence || now < Number(presence.last_seen_ms) + OFFLINE_MS + HOST_GRACE_MS) return lobby;
    const online = new Set(rows.filter((row) => now < Number(row.last_seen_ms) + OFFLINE_MS).map((row) =>
      lobby.members.find((member) => member.subject === row.subject)?.playerId));
    const successor = lobby.room.players.filter((p) => p.connected && online.has(p.playerId) && p.playerId !== host.playerId)
      .sort((a, b) => Number(a.role === "spectator") - Number(b.role === "spectator") || a.playerId.localeCompare(b.playerId))[0];
    if (!successor) {
      if (member) await client.query("UPDATE jb_presence SET next_check_ms=$3 WHERE room_id=$1 AND subject=$2",
        [id, member.subject, now + OFFLINE_MS]);
      return lobby;
    }
    const updated = structuredClone(lobby);
    for (const player of updated.room.players) {
      player.isHost = player.playerId === successor.playerId;
      player.startConfirmed = false;
    }
    updated.room.hostPlayerId = successor.playerId;
    updated.room.lobbyRevision++;
    updated.room.serverTimeMs = now;
    if (member) await client.query("UPDATE jb_presence SET next_check_ms=NULL WHERE room_id=$1 AND subject=$2", [id, member.subject]);
    return updated;
  }
  async touch(roomId: string, subject: string, input = false) {
    return this.transaction(async (client) => {
      await authorizeGuestWrite(client, subject);
      const room = await this.lockRoom(client, roomId);
      if (!room) throw new ServerDenied("denied");
      let lobby = room.data as LobbyState;
      const member = lobby.members.find((m) => m.subject === subject);
      const player = lobby.room.players.find((p) => p.playerId === member?.playerId);
      if (!member || !player) throw new ServerDenied("denied");
      const now = await this.now(client);
      await client.query(`INSERT INTO jb_presence(room_id,subject,last_seen_ms,next_check_ms,last_input_ms) VALUES($1,$2,$3,$4,$3)
        ON CONFLICT(room_id,subject) DO UPDATE SET last_seen_ms=excluded.last_seen_ms,next_check_ms=excluded.next_check_ms,
        last_input_ms=CASE WHEN $5 THEN excluded.last_input_ms ELSE jb_presence.last_input_ms END`,
      [roomId, subject, now, now + OFFLINE_MS, input]);
      const rows = await this.clean(client, roomId, lobby);
      const original = lobby;
      if (!player.connected) {
        const joined = joinLobby(lobby, subject, player.nickname, player.playerId, now);
        if (typeof joined === "string") throw new ServerDenied(joined);
        lobby = joined;
      }
      lobby = await this.elect(client, roomId, lobby, rows, now);
      if (lobby !== original) await this.save(client, room, lobby);
      return lobby;
    });
  }
  async sweep() {
    const candidates = await this.pool.query<{ room_id: string }>(
      `SELECT DISTINCT p.room_id FROM jb_presence p JOIN jb_rooms r ON r.id=p.room_id
       WHERE p.next_check_ms <= floor(extract(epoch FROM clock_timestamp())*1000)::bigint
       OR (p.last_input_ms <= floor(extract(epoch FROM clock_timestamp())*1000)::bigint - 120000
         AND (SELECT count(*) FROM jsonb_array_elements(r.state->'data'->'room'->'players') player
           WHERE player->>'role'='active') > 2
         AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.state->'data'->'members') member
           JOIN jsonb_array_elements(r.state->'data'->'room'->'players') player
             ON player->>'playerId'=member->>'playerId'
           WHERE member->>'subject'=p.subject AND player->>'role'='active'))
       OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.state->'data'->'members') m WHERE m->>'subject'=p.subject)`,
    );
    let changes = 0;
    for (const { room_id: id } of candidates.rows) await this.transaction(async (client) => {
      const room = await this.lockRoom(client, id);
      if (!room) return;
      let lobby = room.data as LobbyState;
      const original = lobby;
      const rows = await this.clean(client, id, lobby);
      const now = await this.now(client);
      for (const row of rows) {
        if (row.next_check_ms === null || Number(row.next_check_ms) > now) continue;
        const member = lobby.members.find((m) => m.subject === row.subject);
        const player = lobby.room.players.find((p) => p.playerId === member?.playerId);
        if (!player) continue;
        if (now >= Number(row.last_seen_ms) + OFFLINE_MS && player.connected) {
          const result = disconnectLobby(lobby, row.subject, now);
          if (typeof result !== "string") lobby = result;
        }
        const next = player.isHost && now < Number(row.last_seen_ms) + OFFLINE_MS + HOST_GRACE_MS
          ? Number(row.last_seen_ms) + OFFLINE_MS + HOST_GRACE_MS : null;
        await client.query("UPDATE jb_presence SET next_check_ms=$3 WHERE room_id=$1 AND subject=$2", [id, row.subject, next]);
      }
      // Preserve two active seats, even when several players become idle together.
      const idle = rows.filter((row) => row.last_input_ms !== null && now - Number(row.last_input_ms) >= AFK_MS)
        .sort((a, b) => Number(a.last_input_ms) - Number(b.last_input_ms) || a.subject.localeCompare(b.subject));
      for (const row of idle) {
        if (lobby.room.players.filter((p) => p.role === "active").length <= 2) break;
        const member = lobby.members.find((m) => m.subject === row.subject);
        const player = lobby.room.players.find((p) => p.playerId === member?.playerId && p.role === "active");
        if (!player) continue;
        if (lobby === original) lobby = structuredClone(lobby);
        const target = lobby.room.players.find((p) => p.playerId === player.playerId);
        if (!target) continue;
        target.role = "spectator"; target.afk = true; target.ready = false; target.startConfirmed = false;
        if (target.isHost) {
          const successor = lobby.room.players.find((p) => p.role === "active" && p.connected)
            ?? lobby.room.players.find((p) => p.role === "active");
          if (successor) { target.isHost = false; successor.isHost = true; lobby.room.hostPlayerId = successor.playerId; }
        }
        for (const p of lobby.room.players) p.startConfirmed = false;
        lobby.room.lobbyRevision++; lobby.room.serverTimeMs = now;
      }
      lobby = await this.elect(client, id, lobby, rows, now);
      if (lobby !== original) { await this.save(client, room, lobby); changes++; }
    });
    return changes;
  }
}
