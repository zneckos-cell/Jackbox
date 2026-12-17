import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";
import { PhaseKey, PhaseClock, Revision, SessionId } from "@jackbox/types";
import { z } from "zod";

export const StoredState = z.strictObject({
  sessionId: SessionId,
  phaseKey: PhaseKey,
  phaseRevision: Revision,
  clock: PhaseClock,
  data: z.record(z.string(), z.json()),
});
export type StoredState = z.infer<typeof StoredState>;
export type Transition = { state: StoredState; event: unknown; result: unknown };
export type Decide = (state: StoredState, nowMs: number, client: PoolClient) => Transition | null | Promise<Transition | null>;
export type Authorize = (state: StoredState, actorId: string) => boolean;
type SessionRow = { revision: number; state: unknown };
type Job = { session_id: string; phase_revision: number; due_at_ms: string | number; lease_token: string };

export class ServerConflict extends Error {}
export class ServerDenied extends Error {}

// Serialize guest writes with linking even if the request guard connection is lost.
export async function authorizeGuestWrite(client: PoolClient, actor: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(actor)) return;
  await client.query("SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [`jb_guest_write:${actor}`]);
  const linked = await client.query("SELECT 1 FROM jb_guest_links WHERE guest_id=$1", [actor]);
  if (linked.rowCount) throw new ServerDenied("denied");
}

// All callers are trusted server adapters. Identity must be verified before entering this API.
export class SessionRepository {
  private readonly pool: Pool;
  constructor(pool: Pool) { this.pool = pool; }

  async migrate() {
    for (const name of ["schema.sql", "schema-drawings.sql"]) {
      const source = new URL(`../${name}`, import.meta.url);
      const built = new URL(`../../${name}`, import.meta.url);
      await this.pool.query(await readFile(existsSync(source) ? source : built, "utf8"));
    }
  }

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async time(client: PoolClient) {
    const result = await client.query<{ ms: string }>(
      "SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms",
    );
    return Number(result.rows[0]?.ms);
  }

  private async schedule(client: PoolClient, state: StoredState) {
    if (!state.clock.paused && state.clock.deadlineMs !== null) {
      await client.query(
        "INSERT INTO jb_deadlines(session_id,phase_revision,due_at_ms) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [state.sessionId, state.phaseRevision, state.clock.deadlineMs],
      );
    }
  }

  async insert(client: PoolClient, input: StoredState) {
    const state = StoredState.parse(input);
    await client.query("INSERT INTO jb_sessions(id,revision,state) VALUES($1,0,$2)", [state.sessionId, state]);
    await this.schedule(client, state);
  }

  // Room membership changes lock the room first and then its session.
  async updateMembership(client: PoolClient, sessionId: string, update: (state: StoredState) => StoredState) {
    const row = (await client.query<SessionRow>("SELECT revision,state FROM jb_sessions WHERE id=$1 FOR UPDATE", [sessionId])).rows[0];
    if (!row) throw new ServerDenied("denied");
    const state = update(StoredState.parse(row.state));
    await this.save(client, row, { state, event: { kind: "membershipChanged" }, result: null });
  }

  async create(input: StoredState) {
    const state = StoredState.parse(input);
    await this.transaction(async (client) => {
      await client.query("INSERT INTO jb_sessions(id,revision,state) VALUES($1,0,$2)", [state.sessionId, state]);
      await this.schedule(client, state);
    });
  }

  private async save(client: PoolClient, row: SessionRow, transition: Transition) {
    const before = StoredState.parse(row.state);
    const state = StoredState.parse(transition.state);
    if (state.sessionId !== before.sessionId || state.phaseRevision < before.phaseRevision)
      throw new ServerConflict("invalidTransition");
    const revision = row.revision + 1;
    await client.query("UPDATE jb_sessions SET revision=$2,state=$3 WHERE id=$1", [state.sessionId, revision, state]);
    await client.query("INSERT INTO jb_events(session_id,revision,event) VALUES($1,$2,$3)", [
      state.sessionId, revision, JSON.stringify(transition.event),
    ]);
    await this.schedule(client, state);
    return revision;
  }

  async command(sessionId: string, actorId: string, commandId: string, normalizedPayload: string,
    authorize: Authorize, decide: Decide, expire: Decide) {
    const hash = createHash("sha256").update(normalizedPayload).digest("hex");
    return this.transaction(async (client) => {
      await authorizeGuestWrite(client, actorId);
      const row = (await client.query<SessionRow>("SELECT revision,state FROM jb_sessions WHERE id=$1 FOR UPDATE", [sessionId])).rows[0];
      if (!row) throw new ServerDenied("denied");
      const state = StoredState.parse(row.state);
      if (!authorize(state, actorId)) throw new ServerDenied("denied");
      const receipt = (await client.query<{ payload_hash: string; result: unknown }>(
        "SELECT payload_hash,result FROM jb_receipts WHERE session_id=$1 AND actor_id=$2 AND command_id=$3",
        [sessionId, actorId, commandId],
      )).rows[0];
      if (receipt) {
        if (receipt.payload_hash !== hash) throw new ServerConflict("conflict");
        return receipt.result;
      }
      const now = await this.time(client);
      if (!state.clock.paused && state.clock.deadlineMs !== null && now >= state.clock.deadlineMs) {
        const transition = await expire(state, now, client);
        if (!transition) throw new ServerConflict("expired");
        await this.save(client, row, transition);
        return { errorCode: "expired" };
      }
      const transition = await decide(state, now, client);
      if (!transition) throw new ServerConflict("conflict");
      const revision = await this.save(client, row, transition);
      const result = { revision, result: transition.result };
      await client.query("INSERT INTO jb_receipts(session_id,actor_id,command_id,payload_hash,result) VALUES($1,$2,$3,$4,$5)",
        [sessionId, actorId, commandId, hash, JSON.stringify(result)]);
      return result;
    });
  }

  async read(id: string, actor: string, authorize: Authorize) {
    const row = (await this.pool.query<SessionRow>("SELECT revision,state FROM jb_sessions WHERE id=$1", [id])).rows[0];
    if (!row) throw new ServerDenied("denied");
    const state = StoredState.parse(row.state);
    if (!authorize(state, actor)) throw new ServerDenied("denied");
    return { state, revision: row.revision };
  }

  async repair() {
    await this.pool.query(`INSERT INTO jb_deadlines(session_id,phase_revision,due_at_ms)
      SELECT id,(state->>'phaseRevision')::integer,(state->'clock'->>'deadlineMs')::bigint
      FROM jb_sessions WHERE state->'clock'->>'paused' = 'false'
      AND state->'clock'->>'deadlineMs' IS NOT NULL ON CONFLICT DO NOTHING`);
  }

  async claim(): Promise<Job | undefined> {
    const token = randomUUID();
    const result = await this.pool.query<Job>(`WITH candidate AS (
      SELECT session_id,phase_revision FROM jb_deadlines
      WHERE due_at_ms <= floor(extract(epoch FROM clock_timestamp())*1000)
      AND (lease_until_ms IS NULL OR lease_until_ms <= floor(extract(epoch FROM clock_timestamp())*1000))
      ORDER BY due_at_ms FOR UPDATE SKIP LOCKED LIMIT 1
    ) UPDATE jb_deadlines j SET lease_token=$1,
      lease_until_ms=floor(extract(epoch FROM clock_timestamp())*1000)+30000
      FROM candidate c WHERE j.session_id=c.session_id AND j.phase_revision=c.phase_revision
      RETURNING j.session_id,j.phase_revision,j.due_at_ms,j.lease_token`, [token]);
    return result.rows[0];
  }

  async runJob(job: Job, expire: Decide) {
    return this.transaction(async (client) => {
      const row = (await client.query<SessionRow>("SELECT revision,state FROM jb_sessions WHERE id=$1 FOR UPDATE", [job.session_id])).rows[0];
      const lease = (await client.query<{ lease_token: string }>(
        "SELECT lease_token FROM jb_deadlines WHERE session_id=$1 AND phase_revision=$2 FOR UPDATE",
        [job.session_id, job.phase_revision],
      )).rows[0];
      if (!row || lease?.lease_token !== job.lease_token) return false;
      const state = StoredState.parse(row.state);
      const now = await this.time(client);
      if (!state.clock.paused && state.phaseRevision === job.phase_revision &&
        state.clock.deadlineMs !== null && now >= state.clock.deadlineMs) {
        const transition = await expire(state, now, client);
        if (!transition) throw new ServerConflict("deadlineTransitionMissing");
        await this.save(client, row, transition);
      } else if (state.phaseRevision === job.phase_revision && !state.clock.paused &&
        state.clock.deadlineMs !== null && now < state.clock.deadlineMs) return false;
      await client.query("DELETE FROM jb_deadlines WHERE session_id=$1 AND phase_revision=$2", [job.session_id, job.phase_revision]);
      return true;
    });
  }
}


export type RoomState = { roomId: string; code: string; data: unknown };
export type RoomTarget = { id: string } | { code: string } | { create: { id: string; code: string } };
export type RoomAuthorize = (room: RoomState | null, actor: string) => boolean;
export type RoomDecide = (room: RoomState | null, nowMs: number) => {
  room: RoomState; session?: StoredState;
  membershipUpdate?: { sessionId: string; update: (state: StoredState) => StoredState };
  resetActivitySubject?: string;
  result: unknown;
} | null;

export class RoomRepository {
  private readonly pool: Pool;
  private readonly sessions: SessionRepository;
  constructor(pool: Pool, sessions: SessionRepository) { this.pool = pool; this.sessions = sessions; }
  async read(id: string, actor: string, authorize: RoomAuthorize) {
    const row = (await this.pool.query<{ state: RoomState }>("SELECT state FROM jb_rooms WHERE id=$1", [id])).rows[0];
    if (!row || !authorize(row.state, actor)) throw new ServerDenied("denied");
    return row.state;
  }

  async command(target: RoomTarget, actor: string, commandId: string, payload: string,
    authorize: RoomAuthorize, decide: RoomDecide) {
    const hash = createHash("sha256").update(payload).digest("hex");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await authorizeGuestWrite(client, actor);
      // Serialize retries even before a room exists.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))", [actor, commandId]);
      const receipt = (await client.query<{ room_id: string; payload_hash: string; result: unknown }>(
        "SELECT room_id,payload_hash,result FROM jb_room_receipts WHERE actor_id=$1 AND command_id=$2",
        [actor, commandId],
      )).rows[0];
      const row = receipt
        ? (await client.query<{ state: RoomState }>("SELECT state FROM jb_rooms WHERE id=$1 FOR UPDATE", [receipt.room_id])).rows[0]
        : "create" in target ? undefined
        : (await client.query<{ state: RoomState }>(
          "id" in target ? "SELECT state FROM jb_rooms WHERE id=$1 FOR UPDATE" : "SELECT state FROM jb_rooms WHERE code=$1 FOR UPDATE",
          ["id" in target ? target.id : target.code],
        )).rows[0];
      const current = row?.state ?? null;
      if ((!current && !("create" in target)) || !authorize(current, actor)) throw new ServerDenied("denied");
      if (receipt) {
        if (receipt.payload_hash !== hash) throw new ServerConflict("conflict");
        await client.query("COMMIT");
        return receipt.result;
      }
      const time = await client.query<{ ms: string }>("SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS ms");
      const transition = decide(current, Number(time.rows[0]?.ms));
      if (!transition) throw new ServerConflict("conflict");
      const room = transition.room;
      if (current && (room.roomId !== current.roomId || room.code !== current.code)) throw new ServerConflict("invalidRoom");
      if (!current && (!("create" in target) || room.roomId !== target.create.id || room.code !== target.create.code))
        throw new ServerConflict("invalidRoom");
      if (current) await client.query("UPDATE jb_rooms SET state=$2,revision=revision+1 WHERE id=$1", [room.roomId, room]);
      else await client.query("INSERT INTO jb_rooms(id,code,revision,state) VALUES($1,$2,0,$3)", [room.roomId, room.code, room]);
      if (transition.session) await this.sessions.insert(client, transition.session);
      if (transition.membershipUpdate)
        await this.sessions.updateMembership(client, transition.membershipUpdate.sessionId, transition.membershipUpdate.update);
      if (transition.resetActivitySubject)
        await client.query("UPDATE jb_presence SET last_input_ms=$3 WHERE room_id=$1 AND subject=$2",
          [room.roomId, transition.resetActivitySubject, Number(time.rows[0]?.ms)]);
      await client.query("INSERT INTO jb_room_receipts(actor_id,command_id,room_id,payload_hash,result) VALUES($1,$2,$3,$4,$5)",
        [actor, commandId, room.roomId, hash, JSON.stringify(transition.result)]);
      await client.query("COMMIT");
      return transition.result;
    } catch (error) {
      await client.query("ROLLBACK");
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505")
        throw new ServerConflict("conflict");
      throw error;
    } finally { client.release(); }
  }
}
