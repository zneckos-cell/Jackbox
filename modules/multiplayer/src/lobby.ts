import { CommandEnvelope, type ErrorCode, type PlayerId, RoomSnapshot } from "@jackbox/types";

function readyToConfirm(room: RoomSnapshot) {
  const active = room.players.filter((player) => player.role === "active");
  return active.length >= 2 && active.every((player) => player.ready);
}

// A server transaction must consume this condition under the same lock as the last confirmation.
export function hasStartConsensus(room: RoomSnapshot): boolean {
  return (
    room.activeSessionSummary === null &&
    readyToConfirm(room) &&
    room.players.every((player) => player.role === "spectator" || player.startConfirmed)
  );
}

// Pure lobby step. Only a trusted adapter may supply the snapshot and verified actor.
export function applyLobbyCommand(
  room: RoomSnapshot,
  actorId: PlayerId,
  input: unknown,
): RoomSnapshot | ErrorCode {
  const parsed = CommandEnvelope.safeParse(input);
  if (!parsed.success) return "invalid";
  const command = parsed.data;
  if (!("expectedLobbyRevision" in command)) return "invalid";
  if (command.roomId !== room.roomId) return "denied";
  const next = RoomSnapshot.parse(room);
  const actor = next.players.find((player) => player.playerId === actorId);
  if (!actor) return "denied";
  if (
    command.expectedLobbyRevision !== room.lobbyRevision ||
    room.activeSessionSummary !== null ||
    hasStartConsensus(room)
  )
    return "conflict";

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
