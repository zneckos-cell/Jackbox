import {
  CommittedOperation,
  DrawingId,
  DrawingSnapshot,
  type DrawingViewer,
} from "@jackbox/types/drawing";

type Viewer = Pick<DrawingViewer, "getDocumentMeta" | "loadDocument" | "replay">;
export type DrawingSyncOptions<T extends Viewer = Viewer> = {
  drawingId: DrawingId;
  // Supplied by the host's current authorization state. Missing permission denies access.
  canRead: (drawingId: DrawingId) => boolean;
  // A fresh, isolated viewer is required so a failed load cannot mutate the live view.
  createViewer: () => T;
};
export type ReceiveResult = "applied" | "duplicate" | "stale" | "needsSnapshot" | "invalid" | "denied";
export type RecoveryResult = "recovered" | "stale" | "invalid" | "denied";

export function createDrawingReceiver<T extends Viewer>({ drawingId: rawId, canRead, createViewer }: DrawingSyncOptions<T>) {
  const drawingId = DrawingId.parse(rawId);
  let viewer: T | null = null;
  let requiredRevision = 0;
  let generation = 0;
  let recovering = false;
  let needsSnapshot = true;
  const recent = new Map<number, string>();

  function reset() {
    generation++;
    viewer = null;
    recovering = false;
    needsSnapshot = true;
    requiredRevision = 0;
    recent.clear();
  }
  function authorized() {
    if (canRead(drawingId)) return true;
    reset();
    return false;
  }
  async function recover(rawSnapshot: unknown, bytes: Uint8Array): Promise<RecoveryResult> {
    if (!authorized()) return "denied";
    const parsed = DrawingSnapshot.safeParse(rawSnapshot);
    if (!parsed.success || parsed.data.drawingId !== drawingId ||
      !(bytes instanceof Uint8Array) || bytes.byteLength !== parsed.data.byteLength) return "invalid";
    const snapshot = parsed.data;
    if (snapshot.revision < requiredRevision) return "stale";
    // Copy before awaiting so a caller cannot change the bytes during verification.
    const copy = Uint8Array.from(bytes);
    const ticket = ++generation;
    recovering = true;
    try {
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", copy));
      const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
      if (!authorized()) return "denied";
      if (ticket !== generation) return "stale";
      if (hash !== snapshot.contentHash) return "invalid";
      const candidate = createViewer();
      const loaded = await candidate.loadDocument(snapshot, copy);
      if (!authorized()) return "denied";
      if (ticket !== generation || snapshot.revision < requiredRevision) return "stale";
      const meta = candidate.getDocumentMeta();
      if (!loaded.ok || meta.drawingId !== drawingId || meta.revision !== snapshot.revision) return "invalid";
      viewer = candidate;
      requiredRevision = snapshot.revision;
      needsSnapshot = false;
      recent.clear();
      return "recovered";
    } catch {
      return "invalid";
    } finally {
      if (ticket === generation) recovering = false;
    }
  }
  function receive(raw: unknown): ReceiveResult {
    if (!authorized()) return "denied";
    const parsed = CommittedOperation.safeParse(raw);
    if (!parsed.success || parsed.data.operation.drawingId !== drawingId) return "invalid";
    const entry = parsed.data;
    const revision = entry.resultingRevision;
    const signature = JSON.stringify(entry);
    if (recent.has(revision)) {
      if (recent.get(revision) === signature) return "duplicate";
      needsSnapshot = true;
      requiredRevision = Math.max(requiredRevision, revision);
      return "needsSnapshot";
    }
    if (revision <= requiredRevision && viewer && !needsSnapshot && !recovering) return "stale";
    requiredRevision = Math.max(requiredRevision, revision);
    if (!viewer || recovering || needsSnapshot || entry.operation.baseRevision !== viewer.getDocumentMeta().revision) {
      needsSnapshot = true;
      return "needsSnapshot";
    }
    const result = viewer.replay(entry);
    if (!result.ok || viewer.getDocumentMeta().revision !== revision) {
      needsSnapshot = true;
      return "needsSnapshot";
    }
    recent.set(revision, signature);
    if (recent.size > 256) recent.delete(recent.keys().next().value as number);
    return "applied";
  }
  return {
    recover,
    receive,
    reset,
    getViewer: () => authorized() && !needsSnapshot && !recovering ? viewer : null,
    getRequiredRevision: () => requiredRevision,
  };
}
