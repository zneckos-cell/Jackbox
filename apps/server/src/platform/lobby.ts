import { CommandEnvelope, type ErrorCode, type PlayerId, RoomSnapshot, type Settings } from "@jackbox/types";
import { applyMockLobbyCommand, hasStartConsensus } from "@jackbox/multiplayer/lobby";

// Subjects are obtained from verified server identity, never from command payloads.
export type LobbyState = {
  room: RoomSnapshot;
  locked: boolean;
  members: { subject: string; playerId: PlayerId }[];
};
type Result = LobbyState | ErrorCode;

export function createLobby(input: {
  roomId: RoomSnapshot["roomId"]; code: RoomSnapshot["code"]; playerId: PlayerId;
  subject: string; nickname: string; settings: Settings; now: number;
}): LobbyState {
  const room = RoomSnapshot.parse({
    schemaVersion: 1, roomId: input.roomId, code: input.code, hostPlayerId: input.playerId,
    lobbyRevision: 0, serverTimeMs: input.now, settings: input.settings, activeSessionSummary: null,
    players: [{ playerId: input.playerId, nickname: input.nickname, role: "active", isHost: true,
      connected: true, ready: false, startConfirmed: false }],
  });
  return { room, locked: false, members: [{ subject: input.subject, playerId: input.playerId }] };
}

export function joinLobby(state: LobbyState, subject: string, nickname: string, playerId: PlayerId, now: number): Result {
  const existing = state.members.find((member) => member.subject === subject);
  if (existing) {
    const room = structuredClone(state.room);
    const player = room.players.find((p) => p.playerId === existing.playerId);
    if (!player) return "denied";
    if (!player.connected) { player.connected = true; room.lobbyRevision++; }
    room.serverTimeMs = now;
    return { ...state, room };
  }
  if (state.locked) return "roomLocked";
  if (hasStartConsensus(state.room)) return "conflict";
  const room = structuredClone(state.room);
  const active = !room.activeSessionSummary && room.players.filter((p) => p.role === "active").length < 12;
  if (room.players.length >= 64 || (!active && !room.settings.spectatorsEnabled)) return "conflict";
  room.players.push({ playerId, nickname, role: active ? "active" : "spectator", isHost: false,
    connected: true, ready: false, startConfirmed: false });
  for (const p of room.players) p.startConfirmed = false;
  room.lobbyRevision++;
  room.serverTimeMs = now;
  const parsed = RoomSnapshot.safeParse(room);
  if (!parsed.success) return "invalid";
  return { ...state, room: parsed.data, members: [...state.members, { subject, playerId }] };
}

export function commandLobby(state: LobbyState, subject: string, input: unknown, now: number): Result {
  const member = state.members.find((m) => m.subject === subject);
  if (!member) return "denied";
  const parsed = CommandEnvelope.safeParse(input);
  if (!parsed.success) return "invalid";
  let command = parsed.data;
  if (command.kind === "leave" && state.room.players.length === 1) {
    if (command.roomId !== state.room.roomId) return "denied";
    const room = structuredClone(state.room);
    const player = room.players.find((p) => p.playerId === member.playerId);
    if (!player) return "denied";
    // Keep a locked record for command receipts while revoking all room access.
    player.connected = false;
    player.startConfirmed = false;
    room.lobbyRevision++;
    room.serverTimeMs = now;
    return { ...state, room: RoomSnapshot.parse(room), locked: true, members: [] };
  }
  if (state.room.activeSessionSummary && (command.kind === "kick" || command.kind === "transferHost" || command.kind === "leave")) {
    if (command.roomId !== state.room.roomId ||
      ("expectedLobbyRevision" in command && command.expectedLobbyRevision !== state.room.lobbyRevision)) return "conflict";
    const room = structuredClone(state.room);
    const actor = room.players.find((p) => p.playerId === member.playerId);
    if (!actor?.connected) return "denied";
    if (command.kind !== "leave" && !actor.isHost) return "denied";
    const targetId = command.kind === "leave" ? actor.playerId : command.payload.targetPlayerId;
    const target = room.players.find((p) => p.playerId === targetId);
    if (!target || (command.kind === "kick" && target === actor)) return "invalid";
    if (command.kind === "transferHost") {
      if (!target.connected) return "invalid";
      actor.isHost = false;
      target.isHost = true;
      room.hostPlayerId = target.playerId;
    } else {
      if (room.players.length <= 1) return "conflict";
      room.players = room.players.filter((p) => p !== target);
      if (target.isHost) {
        const successor = room.players.find((p) => p.connected) ?? room.players[0];
        if (!successor) return "conflict";
        successor.isHost = true;
        room.hostPlayerId = successor.playerId;
      }
    }
    room.lobbyRevision++;
    room.serverTimeMs = now;
    return { ...state, room: RoomSnapshot.parse(room), members: state.members.filter((m) =>
      room.players.some((p) => p.playerId === m.playerId)) };
  }
  if (command.kind === "leave") {
    if (command.roomId !== state.room.roomId || state.room.activeSessionSummary) return "conflict";
    const room = structuredClone(state.room);
    const player = room.players.find((p) => p.playerId === member.playerId);
    if (!player) return "denied";
    room.players = room.players.filter((p) => p.playerId !== member.playerId);
    if (!room.players.length) return "conflict"; // The caller must delete an empty room atomically.
    if (player.isHost) {
      const successor = room.players.find((p) => p.connected) ?? room.players[0];
      if (!successor) return "conflict";
      successor.isHost = true;
      room.hostPlayerId = successor.playerId;
    }
    for (const p of room.players) p.startConfirmed = false;
    room.lobbyRevision++;
    room.serverTimeMs = now;
    return { ...state, room: RoomSnapshot.parse(room), members: state.members.filter((m) => m !== member) };
  }
  if (command.kind === "changeGame") {
    command = { schemaVersion: 1, commandId: command.commandId, roomId: command.roomId,
      expectedLobbyRevision: command.expectedLobbyRevision, kind: "setSettings",
      payload: { settings: { ...state.room.settings, gameKey: command.payload.gameKey } } };
  }
  const result = applyMockLobbyCommand({ room: state.room, locked: state.locked }, member.playerId, command);
  if (typeof result === "string") return result;
  if (command.kind === "setRole" && command.payload.role === "active") {
    const target = result.room.players.find((p) => p.playerId === command.payload.targetPlayerId);
    if (target) delete target.afk;
  }
  const members = state.members.filter((m) => result.room.players.some((p) => p.playerId === m.playerId));
  return { ...result, room: { ...result.room, serverTimeMs: now }, members };
}

export function disconnectLobby(state: LobbyState, subject: string, now: number): Result {
  const member = state.members.find((m) => m.subject === subject);
  if (!member) return "denied";
  const room = structuredClone(state.room);
  const player = room.players.find((p) => p.playerId === member.playerId);
  if (!player) return "denied";
  if (player.connected) {
    player.connected = false;
    for (const p of room.players) p.startConfirmed = false;
    room.lobbyRevision++;
  }
  room.serverTimeMs = now;
  return { ...state, room };
}

export function projectLobby(state: LobbyState, subject: string, now: number): RoomSnapshot | null {
  if (!state.members.some((m) => m.subject === subject)) return null;
  return RoomSnapshot.parse({ ...state.room, serverTimeMs: now });
}
