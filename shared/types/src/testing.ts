// Local fixtures only. No persistence, account login or network access.
import {
  CommittedOperation,
  DrawingOperation,
  DrawingSnapshot,
  FrozenDrawingRef,
  PreviewSegment,
  type DrawingId,
} from "./drawing.ts";
import { type Clock, RoomSnapshot } from "./game.ts";
import type { ViewerContext } from "./platform.ts";
import { Revision, Timestamp } from "./primitives.ts";
import type { DrawingTransport, DrawingUpdate } from "./transport.ts";

export class FakeClock implements Clock {
  #now: number;
  constructor(startMs = 0) {
    this.#now = Timestamp.parse(startMs);
  }
  nowMs() {
    return this.#now;
  }
  advance(ms: number) {
    this.#now = Timestamp.parse(this.#now + Revision.parse(ms));
  }
}

// Stable public test IDs. No credentials. Return fresh objects for every consumer.
export function roomFixture() {
  const member = (suffix: string, nickname: string, role: "active" | "spectator", isHost = false) => ({
    playerId: `00000000-0000-4000-8000-00000000000${suffix}`,
    nickname,
    role,
    isHost,
    connected: true,
    ready: false,
    startConfirmed: false,
  });
  const host = member("1", "Robin", "active", true);
  return RoomSnapshot.parse({
    schemaVersion: 1,
    code: "ABC238",
    roomId: "00000000-0000-4000-8000-000000000004",
    lobbyRevision: 0,
    serverTimeMs: 1000,
    hostPlayerId: host.playerId,
    activeSessionSummary: null,
    players: [host, member("2", "Sam", "active"), member("3", "Alex", "spectator")],
    settings: {
      gameKey: "draw-and-vote",
      locale: "en",
      promptLocale: "sv",
      durationMs: 180000,
      roundsPolicy: "rotation",
      categories: ["easy", "kids"],
      childFriendly: true,
      customPromptEnabled: true,
      earlyFinish: true,
      spectatorsEnabled: true,
      spectatorsCanVote: true,
      spectatorLiveEnabled: true,
      allowRoleChange: true,
      anonymous: true,
      reactionTypes: ["heart", "art"],
    },
  });
}

type MockContext = Pick<ViewerContext, "roomId" | "sessionId" | "phaseRevision"> & {
  writerId: ViewerContext["playerId"];
  clock: Clock;
  deadlineMs: number;
  snapshot: DrawingSnapshot;
  bytes: Uint8Array;
  finalImageRef: FrozenDrawingRef["finalImageRef"];
};

// One drawing and one fixed phase. The test owns viewer resolution and may revoke access.
export function mockDrawingServer(context: MockContext) {
  const snapshot = DrawingSnapshot.parse(context.snapshot);
  const bytes = context.bytes.slice();
  if (bytes.length !== snapshot.byteLength) throw new Error("invalidLength");
  const journal = new Map<string, CommittedOperation>();
  const listeners = new Set<(update: DrawingUpdate) => void>();
  const revision = () => snapshot.revision + journal.size;
  let final: FrozenDrawingRef | undefined;

  function connect(resolve: () => ViewerContext | null): DrawingTransport {
    function allowed(id: DrawingId, write: boolean): boolean {
      const v = resolve();
      if (
        !v ||
        v.roomId !== context.roomId ||
        v.sessionId !== context.sessionId ||
        v.phaseRevision !== context.phaseRevision ||
        id !== snapshot.drawingId ||
        !v.assignedDrawingIds.includes(id)
      )
        return false;
      const writer = v.playerId === context.writerId && v.role === "active" && v.permissions.includes("draw");
      return write ? writer : writer || v.permissions.includes("watch");
    }
    function check(id: DrawingId, write = false) {
      if (!allowed(id, write)) throw new Error("denied");
      if (write && (final || context.clock.nowMs() >= context.deadlineMs)) throw new Error("expired");
    }
    function emit(update: DrawingUpdate) {
      for (const listener of listeners) listener(structuredClone(update));
    }
    return {
      async fetchSnapshotAndCursor(id) {
        check(id);
        return { snapshot: { ...snapshot }, cursor: snapshot.revision, bytes: bytes.slice() };
      },
      subscribeAuthorizedDrawing(id, after, listener) {
        check(id);
        if (!Revision.safeParse(after).success || after < snapshot.revision || after > revision())
          throw new Error("gap");
        let active = true;
        function stop() {
          active = false;
          listeners.delete(deliver);
        }
        function deliver(event: DrawingUpdate) {
          if (!active) return;
          if (allowed(id, false)) listener(event);
          else {
            stop();
            listener({ kind: "revoked" });
          }
        }
        listeners.add(deliver);
        for (const entry of journal.values()) {
          if (entry.resultingRevision > after) deliver({ kind: "commit", entry: structuredClone(entry) });
        }
        return stop;
      },
      async publishPreview(segment) {
        const parsed = PreviewSegment.parse(segment);
        check(parsed.drawingId, true);
        if (parsed.baseRevision !== revision()) throw new Error("gap");
        emit({ kind: "preview", segment: parsed });
      },
      async appendAuthenticatedOps(batch) {
        if (batch.length < 1 || batch.length > 16) throw new RangeError("batchSize");
        const pending = new Map<string, CommittedOperation>();
        const entries = batch.map((raw) => {
          const operation = DrawingOperation.parse(raw);
          check(operation.drawingId, true);
          const prior = journal.get(operation.opId) ?? pending.get(operation.opId);
          if (prior) {
            if (JSON.stringify(prior.operation) !== JSON.stringify(operation)) throw new Error("conflict");
            return prior;
          }
          if (operation.baseRevision !== revision() + pending.size) throw new Error("gap");
          const entry = CommittedOperation.parse({
            operation,
            resultingRevision: operation.baseRevision + 1,
          });
          pending.set(operation.opId, entry);
          return entry;
        });
        for (const [key, entry] of pending) journal.set(key, entry);
        for (const entry of pending.values()) emit({ kind: "commit", entry });
        return structuredClone(entries);
      },
      async submitFinal(id, expected) {
        if (allowed(id, true) && final && expected === final.revision) return { ...final };
        check(id, true);
        if (expected !== revision()) throw new Error("gap");
        final = FrozenDrawingRef.parse({
          drawingId: id,
          revision: expected,
          finalImageRef: context.finalImageRef,
          status: "frozen",
        });
        return { ...final };
      },
    };
  }
  return { connect };
}
