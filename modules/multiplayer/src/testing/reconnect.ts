import { randomUUID } from "node:crypto";
import {
  type ErrorCode,
  Nickname,
  PlayerId,
  RoomCode,
  RoomSnapshot,
  type RoomSnapshot as RoomSnapshotType,
} from "@jackbox/types";
import { applyMockLobbyCommand, hasStartConsensus } from "../lobby.ts";

/** Local test-only bearer credential. It is intentionally unrelated to the public room code. */
export type MockMembershipCredential = string & { readonly __mockMembershipCredential: unique symbol };

export type MockMemberSession = {
  playerId: PlayerId;
  credential: MockMembershipCredential;
};

export type MockJoinResult =
  | { ok: true; room: RoomSnapshotType; membership: MockMemberSession }
  | { ok: false; errorCode: ErrorCode };

export type MockReconnectResult =
  | { ok: true; room: RoomSnapshotType; playerId: PlayerId }
  | { ok: false; errorCode: ErrorCode };

export type MockCommandResult =
  | { ok: true; room: RoomSnapshotType; hasStartConsensus: boolean }
  | { ok: false; errorCode: ErrorCode };

/**
 * In-memory fixture for room membership and reconnect tests. It is not a server,
 * credential issuer, or security boundary; credentials live only in this process.
 */
export function createMockMembershipFixture(initialRoom: RoomSnapshotType, initialLock = false) {
  let room = RoomSnapshot.parse(initialRoom);
  let locked = initialLock;
  const credentials = new Map<MockMembershipCredential, PlayerId>();
  const credentialsByPlayer = new Map<PlayerId, MockMembershipCredential>();

  function snapshot() {
    return RoomSnapshot.parse(room);
  }

  function issueCredential(playerId: PlayerId): MockMembershipCredential {
    const credential = randomUUID() as MockMembershipCredential;
    credentials.set(credential, playerId);
    credentialsByPlayer.set(playerId, credential);
    return credential;
  }

  function credentialFor(playerId: PlayerId): MockMemberSession | null {
    const player = room.players.find((candidate) => candidate.playerId === playerId);
    if (!player?.connected) return null;
    const credential = credentialsByPlayer.get(playerId) ?? issueCredential(playerId);
    return { playerId, credential };
  }

  function view(credential: MockMembershipCredential): MockReconnectResult {
    const playerId = credentials.get(credential);
    const player = playerId ? room.players.find((candidate) => candidate.playerId === playerId) : undefined;
    if (!playerId || !player?.connected) return { ok: false, errorCode: "denied" };
    return { ok: true, room: snapshot(), playerId };
  }

  function command(credential: MockMembershipCredential, input: unknown): MockCommandResult {
    const playerId = credentials.get(credential);
    const player = playerId ? room.players.find((candidate) => candidate.playerId === playerId) : undefined;
    if (!playerId || !player?.connected) return { ok: false, errorCode: "denied" };
    const result = applyMockLobbyCommand({ room, locked }, playerId, input);
    if (typeof result === "string") return { ok: false, errorCode: result };
    room = result.room;
    locked = result.locked;
    return { ok: true, room: snapshot(), hasStartConsensus: hasStartConsensus(room) };
  }

  function join(code: string, nickname: string): MockJoinResult {
    const parsedCode = RoomCode.safeParse(code);
    const parsedNickname = Nickname.safeParse(nickname);
    if (!parsedCode.success || parsedCode.data !== room.code) return { ok: false, errorCode: "denied" };
    if (locked) return { ok: false, errorCode: "roomLocked" };
    if (!parsedNickname.success) return { ok: false, errorCode: "invalid" };
    const duplicateNickname = room.players.some(
      (player) =>
        player.nickname.normalize("NFKC").toLowerCase() ===
        parsedNickname.data.normalize("NFKC").toLowerCase(),
    );
    if (duplicateNickname) return { ok: false, errorCode: "invalid" };

    if (hasStartConsensus(room)) return { ok: false, errorCode: "conflict" };
    const inSession = room.activeSessionSummary !== null;
    const activeCount = room.players.filter((player) => player.role === "active").length;
    const role = inSession || activeCount >= 12 ? "spectator" : "active";
    if (role === "spectator" && !room.settings.spectatorsEnabled) {
      return { ok: false, errorCode: "denied" };
    }

    const playerId = PlayerId.parse(randomUUID());
    const next = RoomSnapshot.safeParse({
      ...room,
      lobbyRevision: room.lobbyRevision + 1,
      players: [
        ...(role === "active" ? room.players.map((p) => ({ ...p, startConfirmed: false })) : room.players),
        {
          playerId,
          nickname: parsedNickname.data,
          role,
          isHost: false,
          connected: true,
          ready: false,
          startConfirmed: false,
        },
      ],
    });
    if (!next.success) return { ok: false, errorCode: "conflict" };
    room = next.data;
    return { ok: true, room: snapshot(), membership: { playerId, credential: issueCredential(playerId) } };
  }

  function disconnect(credential: MockMembershipCredential): MockReconnectResult {
    const playerId = credentials.get(credential);
    if (!playerId) return { ok: false, errorCode: "denied" };
    const player = room.players.find((candidate) => candidate.playerId === playerId);
    if (!player) return { ok: false, errorCode: "denied" };
    if (!player.connected) return { ok: true, room: snapshot(), playerId };
    room = RoomSnapshot.parse({
      ...room,
      lobbyRevision: room.lobbyRevision + 1,
      players: room.players.map((candidate) =>
        candidate.playerId === playerId ? { ...candidate, connected: false } : candidate,
      ),
    });
    return { ok: true, room: snapshot(), playerId };
  }

  function reconnect(credential: MockMembershipCredential): MockReconnectResult {
    const playerId = credentials.get(credential);
    if (!playerId) return { ok: false, errorCode: "denied" };
    const player = room.players.find((candidate) => candidate.playerId === playerId);
    if (!player) return { ok: false, errorCode: "denied" };
    if (player.connected) return { ok: true, room: snapshot(), playerId };
    room = RoomSnapshot.parse({
      ...room,
      lobbyRevision: room.lobbyRevision + 1,
      players: room.players.map((candidate) =>
        candidate.playerId === playerId ? { ...candidate, connected: true } : candidate,
      ),
    });
    return { ok: true, room: snapshot(), playerId };
  }

  function kick(actorId: PlayerId, targetPlayerId: PlayerId): ErrorCode | null {
    const command = {
      schemaVersion: 1,
      commandId: randomUUID(),
      roomId: room.roomId,
      expectedLobbyRevision: room.lobbyRevision,
      kind: "kick",
      payload: { targetPlayerId },
    };
    const result = applyMockLobbyCommand({ room, locked }, actorId, command);
    if (typeof result === "string") return result;
    room = result.room;
    locked = result.locked;
    const credential = credentialsByPlayer.get(targetPlayerId);
    if (credential) {
      credentials.delete(credential);
      credentialsByPlayer.delete(targetPlayerId);
    }
    return null;
  }

  return {
    join,
    credentialFor,
    view,
    command,
    disconnect,
    reconnect,
    kick,
    snapshot,
    /** Test-only toggle because room lock is intentionally absent from RoomSnapshot v1. */
    setLocked(value: boolean) {
      locked = value;
    },
  };
}
