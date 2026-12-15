import { CommandEnvelope, type ErrorCode, type PlayerId, RoomSnapshot } from "@jackbox/types";

function readyToConfirm(room: RoomSnapshot) {
  const active = room.players.filter((player) => player.role === "active");
  return active.length >= 2 && active.every((player) => player.connected && player.ready);
}

// A server transaction must consume this condition under the same lock as the last confirmation.
export function hasStartConsensus(room: RoomSnapshot): boolean {
  return (
    room.activeSessionSummary === null &&
    readyToConfirm(room) &&
    room.players.every((player) => player.role === "spectator" || player.startConfirmed)
  );
}

function validateLobbyCommand(room: RoomSnapshot, actorId: PlayerId, input: unknown) {
  const parsed = CommandEnvelope.safeParse(input);
  if (!parsed.success) return "invalid";
  const command = parsed.data;
  if (!("expectedLobbyRevision" in command)) return "invalid";
  if (command.roomId !== room.roomId) return "denied";
  const next = RoomSnapshot.parse(room);
  const actor = next.players.find((player) => player.playerId === actorId);
  if (!actor?.connected) return "denied";
  if (
    command.expectedLobbyRevision !== room.lobbyRevision ||
    room.activeSessionSummary !== null ||
    hasStartConsensus(room)
  )
    return "conflict";

  return { next, actor, command };
}

// RoomSnapshot v1 has no lock field. Keep it in local test state until the shared projection is agreed.
type MockLobby = { room: RoomSnapshot; locked: boolean };

export function applyMockLobbyCommand(
  state: MockLobby,
  actorId: PlayerId,
  input: unknown,
): MockLobby | ErrorCode {
  const parsed = validateLobbyCommand(state.room, actorId, input);
  if (typeof parsed === "string") return parsed;
  const { command, actor, next } = parsed;
  if (command.kind === "lockRoom") {
    if (!actor.isHost) return "denied";
    const { locked } = command.payload;
    if (locked !== state.locked) next.lobbyRevision++;
    const room = RoomSnapshot.safeParse(next);
    return room.success ? { room: room.data, locked } : "invalid";
  }
  const room = transition(parsed);
  return typeof room === "string" ? room : { room, locked: state.locked };
}

// Check only the entry gate. Membership and reconnect are handled separately.
export function checkMockJoin(state: MockLobby, input: unknown): ErrorCode | null {
  const parsed = CommandEnvelope.safeParse(input);
  if (!parsed.success || parsed.data.kind !== "join") return "invalid";
  if (parsed.data.payload.code !== state.room.code) return "denied";
  return state.locked ? "roomLocked" : null;
}

// Pure lobby step. Only a trusted adapter may supply the snapshot and verified actor.
export function applyLobbyCommand(
  room: RoomSnapshot,
  actorId: PlayerId,
  input: unknown,
): RoomSnapshot | ErrorCode {
  const parsed = validateLobbyCommand(room, actorId, input);
  return typeof parsed === "string" ? parsed : transition(parsed);
}

function transition({
  next,
  actor,
  command,
}: Exclude<ReturnType<typeof validateLobbyCommand>, string>): RoomSnapshot | ErrorCode {
  let reset = false;
  switch (command.kind) {
    case "setReady":
      if (actor.role !== "active") return "denied";
      if (actor.ready === command.payload.ready) return next;
      actor.ready = command.payload.ready;
      reset = !actor.ready;
      break;
    case "confirmStart":
      if (actor.role !== "active") return "denied";
      if (!readyToConfirm(next)) return "notReady";
      if (actor.startConfirmed) return next;
      actor.startConfirmed = true;
      break;
    case "transferHost": {
      if (!actor.isHost) return "denied";
      const target = next.players.find((player) => player.playerId === command.payload.targetPlayerId);
      if (!target?.connected) return "invalid";
      if (target === actor) return next;
      actor.isHost = false;
      target.isHost = true;
      next.hostPlayerId = target.playerId;
      break;
    }
    case "kick": {
      if (!actor.isHost) return "denied";
      const target = next.players.find((player) => player.playerId === command.payload.targetPlayerId);
      if (!target || actor === target) return "invalid";
      next.players = next.players.filter((player) => player !== target);
      reset = target.role === "active";
      break;
    }
    case "setRole": {
      if (!actor.isHost) return "denied";
      const { targetPlayerId, role } = command.payload;
      const target = next.players.find((player) => player.playerId === targetPlayerId);
      if (!target) return "invalid";
      if (target.role === role) return next;
      if (role === "spectator" && !next.settings.spectatorsEnabled) return "denied";
      target.role = role;
      target.ready = false;
      reset = true;
      break;
    }
    case "setSettings":
      if (!actor.isHost) return "denied";
      if (JSON.stringify(next.settings) === JSON.stringify(command.payload.settings)) return next;
      if (!command.payload.settings.spectatorsEnabled && next.players.some((p) => p.role === "spectator"))
        return "conflict";
      next.settings = command.payload.settings;
      reset = true;
      break;
    default:
      return "invalid";
  }

  if (reset) {
    for (const player of next.players) player.startConfirmed = false;
  }
  next.lobbyRevision++;
  const result = RoomSnapshot.safeParse(next);
  return result.success ? result.data : "invalid";
}
