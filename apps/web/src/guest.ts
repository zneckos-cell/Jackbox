import { randomUUID } from "node:crypto";
import { CommandEnvelope, Nickname, RoomCode, RoomSnapshot } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";

// Preview only. A real gateway will supply membership and authoritative state.
export function joinPreview(rawCode: string, rawName: string) {
  const room = roomFixture();
  const code = RoomCode.safeParse(rawCode.trim().toUpperCase());
  if (!code.success || code.data !== room.code) return { error: "invalidCode" } as const;
  const name = Nickname.safeParse(rawName);
  if (!name.success) return { error: "invalidName" } as const;
  const intent = CommandEnvelope.parse({
    schemaVersion: 1,
    commandId: randomUUID(),
    kind: "join",
    payload: { code: code.data, nickname: name.data },
  });
  if (intent.kind !== "join") throw Error("unexpectedCommand");
  const playerId = randomUUID();
  const guest = {
    playerId,
    nickname: intent.payload.nickname,
    role: "active",
    connected: true,
    isHost: false,
    ready: false,
    startConfirmed: false,
  };
  const joined = RoomSnapshot.safeParse({ ...room, players: [...room.players, guest] });
  if (!joined.success) return { error: "taken" } as const;
  return { room: joined.data, playerId } as const;
}
