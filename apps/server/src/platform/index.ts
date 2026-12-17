import { randomInt, randomUUID } from "node:crypto";
import { hasStartConsensus } from "@jackbox/multiplayer/lobby";
import { restorePenJournal } from "@jackbox/drawing-engine/journal";
import {
  CommandResult, defaultGalleryQuery, PlayerId, RoomCode, RoomId, SessionId, type CommandEnvelope, type FrozenDrawingRef,
} from "@jackbox/types";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingId, LayerId, PreviewSegment } from "@jackbox/types/drawing";
import type { Pool } from "pg";
import { z } from "zod";
import { type RoomRepository, type SessionRepository, ServerConflict, ServerDenied, type RoomState, type StoredState } from "../repository.ts";
import { changeGame, expireGame, pack, privateId, projectGame, relayDrawId, startGame, unpack, validGameCategories, viewerFor, type PlatformGame } from "./game.ts";
import type { BlindRelayState } from "@jackbox/drawing-relay/plugin";
import { createLobby, joinLobby, commandLobby, projectLobby, type LobbyState } from "./lobby.ts";
import { DrawingStore, renderPng, type DrawingAccess } from "./drawings.ts";
import { LivePreviews } from "./live.ts";
import { PresenceService } from "./presence.ts";
import { createGalleryZip, type GalleryZipEntry } from "./gallery-zip.ts";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function code() {
  return RoomCode.parse(Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(""));
}
function lobbyOf(room: RoomState): LobbyState { return room.data as LobbyState; }
function roomOf(lobby: LobbyState): RoomState {
  return { roomId: lobby.room.roomId, code: lobby.room.code, data: lobby };
}
function isMember(room: RoomState | null, subject: string) {
  return !!room && lobbyOf(room).members.some((m) => m.subject === subject);
}
function layerFor(drawing: string) { return LayerId.parse(privateId(drawing, "layer")); }
function accessFor(data: PlatformGame, subject: string, drawing: string, revision: number): DrawingAccess {
  const viewer = viewerFor(data, subject);
  const phase = data.game.phase;
  const drawingId = DrawingId.parse(drawing);
  if (phase.phaseKey !== "draw" || phase.phaseRevision !== revision || !viewer.assignedDrawingIds.includes(drawingId))
    throw new ServerDenied("denied");
  return { viewer, phase: "draw", phaseRevision: revision, clock: phase.clock, drawingId,
    writableLayers: [layerFor(drawing)] };
}
function writableLayersFor(data: PlatformGame, access: DrawingAccess, owners: Record<string, string | string[]>) {
  const free = data.gameKey === "drawing-relay" && !data.lobby.room.settings.relaySettings?.lockPrevious;
  const owned = Object.entries(owners).filter(([, owner]) => free || owner === access.viewer.playerId ||
    (Array.isArray(owner) && owner.includes(access.viewer.playerId))).map(([id]) => LayerId.parse(id));
  return [...new Set([layerFor(access.drawingId), ...owned])];
}
async function initializeDrawing(store: DrawingStore, access: DrawingAccess, data: PlatformGame,
  previous: FrozenDrawingRef | undefined) {
  const drawing = access.drawingId;
  if (previous) {
    const lockPrevious = data.lobby.room.settings.relaySettings?.lockPrevious ?? true;
    const step = data.gameKey === "drawing-relay"
      ? (data.game as import("@jackbox/drawing-relay/plugin").RelayState).step : 0;
    const created = await store.createFromFrozen(access, previous, {
      lockPrevious, newLayerId: layerFor(drawing), layerName: String(step + 1),
    });
    if (!lockPrevious) access.writableLayers = Object.keys(created.layerOwners).map((id) => LayerId.parse(id));
    return created.revision;
  }
  const initial = DrawingDocument.parse({ drawingId: drawing, formatVersion: 1, engineVersion: DRAWING_ENGINE_VERSION,
    revision: 0, width: 1920, height: 1080, background: "#ffffffff", committedFilters: [],
    orderedLayers: [{ id: layerFor(drawing), name: "1", locked: false, visible: true, opacity: 1, blendMode: "normal" }] });
  await store.create(access, initial);
  return 0;
}

// Called under the session row lock by the deadline worker. Capture the last
// committed journal even for disconnected players and untouched canvases.
async function expirePlatform(stored: StoredState, now: number, client: import("pg").PoolClient) {
  const data = unpack(stored);
  const latest = new Map<DrawingId, FrozenDrawingRef>();
  if (data.gameKey === "drawing-relay" && data.lobby.room.settings.relaySettings?.mode === "blind" &&
    stored.phaseKey === "draw" && !stored.clock.paused && stored.clock.deadlineMs !== null && now >= stored.clock.deadlineMs) {
    const state = data.game as BlindRelayState;
    const store = new DrawingStore(client, true);
    for (const assignment of state.plan[state.step] ?? []) {
      const drawingId = relayDrawId(data.seed, assignment.chainId, state.step);
      if (state.entries.some((e) => e.chainId === assignment.chainId && e.step === state.step && e.frozen)) continue;
      const member = data.lobby.members.find((m) => m.playerId === assignment.drawerId);
      if (!member) continue;
      const lobby = structuredClone(data.lobby);
      const player = lobby.room.players.find((p) => p.playerId === assignment.drawerId);
      if (!player) continue;
      player.connected = true;
      player.role = "active";
      const viewer = viewerFor({ ...data, lobby }, member.subject);
      viewer.permissions = ["draw"];
      viewer.assignedDrawingIds = [drawingId];
      const access: DrawingAccess = { viewer, phase: "draw", phaseRevision: stored.phaseRevision,
        clock: stored.clock, drawingId, writableLayers: [layerFor(drawingId)] };
      const row = (await client.query<{ revision: number; frozen_ref: unknown }>(
        "SELECT revision,frozen_ref FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2 FOR UPDATE",
        [data.sessionId, drawingId],
      )).rows[0];
      const previous = [...state.entries].reverse().find((e) =>
        e.chainId === assignment.chainId && e.step < state.step && e.frozen)?.frozen;
      const revision = row?.revision ?? await initializeDrawing(store, access, data, previous);
      latest.set(drawingId, row?.frozen_ref ? (await import("@jackbox/types")).FrozenDrawingRef.parse(row.frozen_ref)
        : await store.freeze(access, revision));
    }
  }
  return expireGame(stored, now, latest);
}
function containsRef(value: unknown, ref: string): boolean {
  if (value === ref) return true;
  if (Array.isArray(value)) return value.some((v) => containsRef(v, ref));
  if (value && typeof value === "object") return Object.values(value).some((v) => containsRef(v, ref));
  return false;
}
const drawingRequest = z.strictObject({
  sessionId: SessionId, commandId: z.string().uuid(), expectedPhaseRevision: z.int().nonnegative(),
  operations: z.array(z.unknown()).max(32).optional(),
});

export function createPlatform(pool: Pool, sessions: SessionRepository, rooms: RoomRepository) {
  const previews = new LivePreviews();
  const presence = new PresenceService(pool, sessions);
  const liveImages = new Map<string, { png: string; created: number }>();
  async function execute(subject: string, command: CommandEnvelope): Promise<unknown> {
    if (command.kind === "createRoom" || command.kind === "join" || !("sessionId" in command)) {
      const creating = command.kind === "createRoom";
      const joining = command.kind === "join";
      if (!creating && !joining && !("roomId" in command)) throw new ServerDenied("denied");
      const target = creating ? { create: { id: RoomId.parse(randomUUID()), code: code() } }
        : joining ? { code: command.payload.code } : { id: "roomId" in command ? command.roomId : "" };
      const receipt = await rooms.command(target, subject, command.commandId, JSON.stringify(command),
        (room, actor) => creating ? !room || isMember(room, actor) : joining ? !!room : isMember(room, actor),
        (room, now) => {
          let lobby: LobbyState | string;
          if (command.kind === "createRoom" && "create" in target) {
            lobby = createLobby({ roomId: RoomId.parse(target.create.id), code: RoomCode.parse(target.create.code),
              playerId: PlayerId.parse(randomUUID()), subject, nickname: command.payload.nickname,
              settings: command.payload.settings, now });
          } else if (command.kind === "join" && room) {
            lobby = joinLobby(lobbyOf(room), subject, command.payload.nickname, PlayerId.parse(randomUUID()), now);
          } else if (room) lobby = commandLobby(lobbyOf(room), subject, command, now);
          else return null;
          if (typeof lobby === "string") {
            if (lobby === "denied") throw new ServerDenied(lobby);
            throw new ServerConflict(lobby);
          }
          if ((command.kind === "createRoom" || command.kind === "setSettings" || command.kind === "changeGame") &&
            !validGameCategories(lobby.room.settings)) throw new ServerConflict("invalidCategories");
          let session: StoredState | undefined;
          if (hasStartConsensus(lobby.room)) {
            const game = startGame(lobby, SessionId.parse(randomUUID()), now);
            lobby = { ...lobby, room: { ...lobby.room, activeSessionSummary: {
              sessionId: game.sessionId, phaseKey: game.game.phase.phaseKey, phaseRevision: game.game.phase.phaseRevision,
            } } };
            session = pack({ ...game, lobby });
          }
          const member = lobby.members.find((m) => m.subject === subject);
          const membershipUpdate = !session && room && lobby.room.activeSessionSummary && roomOf(lobby).roomId === room.roomId
            ? { sessionId: lobby.room.activeSessionSummary.sessionId,
              update: (state: StoredState) => pack({ ...unpack(state), lobby }) } : undefined;
          const resetActivitySubject = command.kind === "setRole" && command.payload.role === "active"
            ? lobby.members.find((m) => m.playerId === command.payload.targetPlayerId)?.subject : undefined;
          return { room: roomOf(lobby), ...(session ? { session } : {}), ...(membershipUpdate ? { membershipUpdate } : {}),
            ...(resetActivitySubject ? { resetActivitySubject } : {}),
            result: { roomId: lobby.room.roomId, playerId: member?.playerId ?? null, revision: lobby.room.lobbyRevision } };
        });
      const result = receipt as { roomId: string; playerId: string | null; revision: number };
      if (creating || joining) {
        const room = await rooms.read(result.roomId, subject, isMember);
        const lobby = lobbyOf(room);
        return { ok: true, room: projectLobby(lobby, subject, Date.now()), playerId: result.playerId };
      }
      return CommandResult.parse({ schemaVersion: 1, commandId: command.commandId, ok: true, latestRevision: result.revision });
    }
    if (command.kind === "rematch") {
      const result = await rooms.command({ id: command.roomId }, subject, command.commandId, JSON.stringify(command),
        isMember, (room) => {
          if (!room) return null;
          const lobby = structuredClone(lobbyOf(room));
          const member = lobby.members.find((m) => m.subject === subject);
          if (member?.playerId !== lobby.room.hostPlayerId) throw new ServerDenied("denied");
          if (lobby.room.activeSessionSummary?.sessionId !== command.sessionId) throw new ServerConflict("conflict");
          lobby.room.activeSessionSummary = null;
          lobby.room.lobbyRevision++;
          lobby.room.serverTimeMs = Date.now();
          for (const player of lobby.room.players) { player.ready = false; player.startConfirmed = false; }
          return { room: roomOf(lobby), result: { revision: lobby.room.lobbyRevision },
            membershipUpdate: { sessionId: command.sessionId, update: (state: StoredState) => {
              const data = unpack(state);
              if (data.roomId !== command.roomId || state.phaseKey !== "gallery" ||
                state.phaseRevision !== command.expectedPhaseRevision) throw new ServerConflict("conflict");
              // Keep a read-only gallery for participants who are still viewing it.
              return pack({ ...data, archived: true });
            } } };
        });
      return CommandResult.parse({ schemaVersion: 1, commandId: command.commandId, ok: true,
        latestRevision: (result as { revision: number }).revision });
    }
    const authorize = (state: import("../repository.ts").StoredState, actor: string) => {
      try { viewerFor(unpack(state), actor); return true; } catch { return false; }
    };
    const result = await sessions.command(command.sessionId, subject, command.commandId, JSON.stringify(command),
      authorize, async (stored, now, client) => {
        const data = unpack(stored);
        if (data.archived && command.kind !== "setGalleryPage" && command.kind !== "setGalleryQuery")
          throw new ServerDenied("denied");
        if (command.roomId !== data.roomId || command.expectedPhaseRevision !== stored.phaseRevision)
          throw new ServerConflict("conflict");
        let frozen: FrozenDrawingRef | null = null;
        if (command.kind === "submitDrawing") {
          const access = accessFor(data, subject, command.payload.drawingId, stored.phaseRevision);
          frozen = await new DrawingStore(client).freeze(access, command.payload.expectedRevision);
        }
        const changed = changeGame(data, subject, command, now, frozen);
        if (!changed.ok) {
          if (changed.code === "denied") throw new ServerDenied(changed.code);
          throw new ServerConflict(changed.code);
        }
        return { state: pack(changed.data), event: { kind: "commandApplied" }, result: null };
      }, expirePlatform);
    if ("errorCode" in (result as object)) throw new ServerConflict("expired");
    const revision = (result as { revision: number }).revision;
    return CommandResult.parse({ schemaVersion: 1, commandId: command.commandId, ok: true, latestRevision: revision });
  }
  async function handle(subject: string, command: CommandEnvelope): Promise<unknown> {
    if (command.kind === "activity") {
      const lobby = await presence.touch(command.roomId, subject, true);
      return CommandResult.parse({ schemaVersion: 1, commandId: command.commandId, ok: true, latestRevision: lobby.room.lobbyRevision });
    }
    if ("roomId" in command) await presence.touch(command.roomId, subject, true);
    const result = await execute(subject, command);
    if ((command.kind === "createRoom" || command.kind === "join") && result && typeof result === "object" &&
      "room" in result && result.room && typeof result.room === "object" && "roomId" in result.room)
      await presence.touch(RoomId.parse(result.room.roomId), subject);
    return result;
  }
  async function view(subject: string, kind: "room" | "session", id: string) {
    if (kind === "room") {
      const lobby = await presence.touch(id, subject);
      const room = projectLobby(lobby, subject, Date.now());
      if (room?.activeSessionSummary) {
        const { state } = await sessions.read(room.activeSessionSummary.sessionId, subject, (stored, actor) => {
          try { viewerFor(unpack(stored), actor); return true; } catch { return false; }
        });
        room.activeSessionSummary = { sessionId: state.sessionId, phaseKey: state.phaseKey, phaseRevision: state.phaseRevision };
      }
      return room;
    }
    const membership = await sessions.read(id, subject, (stored, actor) =>
      unpack(stored).lobby.members.some((member) => member.subject === actor));
    await presence.touch(unpack(membership.state).roomId, subject);
    const { state } = await sessions.read(id, subject, (stored, actor) => {
      try { viewerFor(unpack(stored), actor); return true; } catch { return false; }
    });
    return projectGame(unpack(state), subject, Date.now());
  }
  async function write(subject: string, drawing: string, raw: unknown) {
    const request = drawingRequest.parse(raw);
    const result = await sessions.command(request.sessionId, subject, request.commandId,
      JSON.stringify({ drawing, ...request }), (state, actor) => {
        try { viewerFor(unpack(state), actor); return true; } catch { return false; }
      }, async (state, _now, client) => {
        const data = unpack(state);
        const access = accessFor(data, subject, drawing, request.expectedPhaseRevision);
        const store = new DrawingStore(client);
        const row = await client.query<{ revision: number; layer_owners: Record<string, string> }>("SELECT revision,layer_owners FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2 FOR UPDATE",
          [request.sessionId, drawing]);
        let revision: number = row.rows[0]?.revision ?? 0;
        if (row.rows[0]) {
          access.writableLayers = writableLayersFor(data, access, row.rows[0].layer_owners);
        }
        if (!row.rows.length) {
          const relay = data.gameKey === "drawing-relay" ? data.game as import("@jackbox/drawing-relay/plugin").RelayState : null;
          const assignment = relay?.plan[relay.step]?.find((a) => a.drawerId === access.viewer.playerId);
          const previous = assignment && [...(relay?.entries ?? [])].reverse()
            .find((entry) => entry.chainId === assignment.chainId && entry.step < (relay?.step ?? 0) && entry.frozen)?.frozen;
          revision = await initializeDrawing(store, access, data, previous);
        }
        if (request.operations?.length) revision = await store.append(access, request.operations);
        return { state, event: { kind: "drawingChanged", drawingId: drawing },
          result: { drawingRevision: revision, layerId: layerFor(drawing) } };
      }, expirePlatform);
    if ("errorCode" in (result as object)) throw new ServerConflict("expired");
    return result;
  }
  async function image(subject: string, ref: string): Promise<Uint8Array> {
    const row = (await pool.query<{ session_id: string; png: Uint8Array }>(
      "SELECT session_id,png FROM jb_drawings WHERE frozen_ref->>'finalImageRef'=$1", [ref],
    )).rows[0];
    if (!row?.png) throw new ServerDenied("denied");
    const { state } = await sessions.read(row.session_id, subject, (stored, actor) => {
      try { viewerFor(unpack(stored), actor); return true; } catch { return false; }
    });
    const data = unpack(state);
    if (data.archived) await rooms.read(data.roomId, subject, isMember);
    if (!containsRef(projectGame(data, subject, Date.now()).phase, ref)) throw new ServerDenied("denied");
    return row.png;
  }
  async function galleryZip(subject: string, session: string) {
    const id = SessionId.parse(session);
    const { state } = await sessions.read(id, subject, (stored, actor) => {
      try { viewerFor(unpack(stored), actor); return true; } catch { return false; }
    });
    if (state.phaseKey !== "gallery") throw new ServerDenied("denied");
    const data = structuredClone(unpack(state));
    if (data.archived) await rooms.read(data.roomId, subject, isMember);
    data.game.galleryViews = {};
    const entries: GalleryZipEntry[] = [];
    for (let page = 0; ; page++) {
      if ("galleryPage" in data.game) {
        data.game.galleryPage = page;
        data.game.galleryQuery = { ...defaultGalleryQuery, filters: {}, page };
      }
      const phase = projectGame(data, subject, Date.now()).phase;
      if (phase.phaseKey !== "gallery" || !phase.presentation) throw new ServerDenied("denied");
      entries.push(...phase.presentation.entries);
      if (entries.length > 2048) throw new RangeError("galleryTooLarge");
      if (page + 1 >= phase.presentation.pageCount) break;
    }
    return createGalleryZip(entries, async (ref) => {
      const row = (await pool.query<{ png: Uint8Array }>(
        "SELECT png FROM jb_drawings WHERE session_id=$1 AND frozen_ref->>'finalImageRef'=$2",
        [id, ref],
      )).rows[0];
      if (!row?.png) throw new ServerConflict("missingImage");
      return row.png;
    });
  }
  async function read(subject: string, drawing: string, session: string) {
    const sessionId = SessionId.parse(session);
    const { state } = await sessions.read(sessionId, subject, (stored, actor) => {
      try { viewerFor(unpack(stored), actor); return true; } catch { return false; }
    });
    const data = unpack(state);
    const access = accessFor(data, subject, drawing, state.phaseRevision);
    const row = (await pool.query<{ journal: Uint8Array; revision: number; layer_owners: Record<string, string | string[]> }>(
      "SELECT journal,revision,layer_owners FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2 AND owner_id=$3 AND phase_revision<=$4",
      [sessionId, access.drawingId, access.viewer.playerId, access.phaseRevision],
    )).rows[0];
    if (!row) throw new ServerDenied("denied");
    return { journal: Buffer.from(row.journal).toString("base64"), revision: row.revision, layerId: layerFor(drawing),
      writableLayers: writableLayersFor(data, access, row.layer_owners) };
  }
  async function liveGame(subject: string, session: string) {
    const id = SessionId.parse(session);
    const { state } = await sessions.read(id, subject, (stored, actor) => {
      try { viewerFor(unpack(stored), actor); return true; } catch { return false; }
    });
    const data = unpack(state);
    const viewer = viewerFor(data, subject);
    if (state.phaseKey !== "draw") throw new ServerDenied("denied");
    return { state, data, viewer };
  }
  async function liveList(subject: string, session: string) {
    const { data, viewer } = await liveGame(subject, session);
    const spectator = viewer.role === "spectator" && data.lobby.room.settings.spectatorLiveEnabled;
    const shared = viewer.role === "active" && data.gameKey === "drawing-relay" &&
      data.lobby.room.settings.relaySettings?.mode === "shared";
    if (!spectator && !shared) throw new ServerDenied("denied");
    const assignments = data.gameKey === "draw-and-vote"
      ? (data.game as import("@jackbox/draw-and-vote/session").DrawVoteSession).assignments
      : (data.game as import("@jackbox/drawing-relay/plugin").RelayState).plan[
        (data.game as import("@jackbox/drawing-relay/plugin").RelayState).step
      ]?.map((a) => ({ authorId: a.drawerId, drawingId: DrawingId.parse(privateId(data.seed, `relay:${a.chainId}:${a.step}`)) })) ?? [];
    const rows = await pool.query<{ drawing_id: string; owner_id: string }>(
      "SELECT drawing_id,owner_id FROM jb_drawings WHERE session_id=$1 AND phase_revision<=$2",
      [data.sessionId, data.game.phase.phaseRevision],
    );
    return assignments.flatMap((a) => {
      if (!rows.rows.some((r) => r.drawing_id === a.drawingId && r.owner_id === a.authorId)) return [];
      const player = data.lobby.room.players.find((p) => p.playerId === a.authorId);
      return player ? [{ drawingId: a.drawingId, playerId: player.playerId, nickname: player.nickname }] : [];
    });
  }
  async function liveRead(subject: string, session: string, drawing: string) {
    const { state } = await liveGame(subject, session);
    const allowed = await liveList(subject, session);
    const id = DrawingId.parse(drawing);
    if (!allowed.some((entry) => entry.drawingId === id)) throw new ServerDenied("denied");
    const row = (await pool.query<{ journal: Uint8Array; revision: number }>(
      "SELECT journal,revision FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2", [session, id],
    )).rows[0];
    if (!row) throw new ServerDenied("denied");
    const segments = previews.read(SessionId.parse(session), id, state.phaseRevision, row.revision);
    const key = `${session}:${id}:${state.phaseRevision}:${row.revision}:` +
      segments.map((segment) => `${segment.opId}:${segment.sequence}`).sort().join(",");
    const cached = liveImages.get(key);
    if (cached && Date.now() - cached.created < 2000) return { png: cached.png, revision: row.revision };
    const restored = await restorePenJournal(row.journal, id);
    if (restored.discarded || restored.operations.length !== row.revision) throw new ServerConflict("invalidJournal");
    for (const segment of segments) restored.engine.showPreview(segment);
    // Send only the visible composite. Journals can contain hidden layers and undone marks.
    const png = renderPng(restored.engine, 960).toString("base64");
    if (liveImages.size >= 32) liveImages.delete(liveImages.keys().next().value ?? "");
    liveImages.set(key, { png, created: Date.now() });
    return { png, revision: row.revision };
  }
  async function livePublish(subject: string, session: string, drawing: string, raw: unknown) {
    const input = z.strictObject({ expectedPhaseRevision: z.int().nonnegative(), segment: PreviewSegment }).parse(raw);
    const { data, state } = await liveGame(subject, session);
    const access = accessFor(data, subject, drawing, input.expectedPhaseRevision);
    if (!previews.allowRequest(subject)) throw new ServerConflict("rateLimited");
    const clock = state.clock;
    if (input.segment.drawingId !== access.drawingId || clock.paused || clock.deadlineMs === null)
      throw new ServerDenied("denied");
    const row = (await pool.query<{ owner_id: string; revision: number; phase_revision: number; journal: Uint8Array;
      layer_owners: Record<string, unknown>; ms: string; frozen_ref: unknown }>(
      `SELECT owner_id,revision,phase_revision,journal,layer_owners,frozen_ref,
        floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS ms
        FROM jb_drawings WHERE session_id=$1 AND drawing_id=$2`, [session, drawing],
    )).rows[0];
    if (!row || row.owner_id !== access.viewer.playerId || row.phase_revision > state.phaseRevision || row.frozen_ref ||
      Number(row.ms) >= clock.deadlineMs || row.revision !== input.segment.baseRevision) throw new ServerDenied("denied");
    const layer = input.segment.layerId;
    const owner = row.layer_owners[layer];
    const allowed = layer === layerFor(drawing) || (owner !== undefined &&
      (owner === access.viewer.playerId || (Array.isArray(owner) && owner.includes(access.viewer.playerId)) ||
        (data.gameKey === "drawing-relay" && !data.lobby.room.settings.relaySettings?.lockPrevious)));
    if (!allowed) throw new ServerDenied("denied");
    const restored = await restorePenJournal(row.journal, access.drawingId);
    if (restored.discarded || !restored.engine.getDocumentMeta().orderedLayers.some((l) => l.id === layer && !l.locked && l.visible))
      throw new ServerDenied("denied");
    return { accepted: previews.publish(data.sessionId, state.phaseRevision, input.segment) };
  }
  return { handle, view, expire: expirePlatform, maintenance: async () => { await presence.sweep(); }, drawings: { write, image, read, galleryZip,
    live: { list: liveList, read: liveRead, publish: livePublish } } };
}
