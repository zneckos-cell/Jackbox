import type {
  CommittedOperation,
  DrawingId,
  DrawingOperation,
  DrawingSnapshot,
  FrozenDrawingRef,
  PreviewSegment,
  Unsubscribe,
} from "./drawing.ts";

export type DrawingUpdate =
  | { kind: "preview"; segment: PreviewSegment }
  | { kind: "commit"; entry: CommittedOperation }
  | { kind: "revoked" | "gap" };

export interface DrawingReader {
  fetchSnapshotAndCursor(
    drawingId: DrawingId,
  ): Promise<{ snapshot: DrawingSnapshot; cursor: number; bytes: Uint8Array }>;
  subscribeAuthorizedDrawing(
    drawingId: DrawingId,
    afterRevision: number,
    listener: (event: DrawingUpdate) => void,
  ): Unsubscribe;
}

export interface DrawingTransport extends DrawingReader {
  publishPreview(segment: PreviewSegment): Promise<void>;
  appendAuthenticatedOps(batch: readonly DrawingOperation[]): Promise<readonly CommittedOperation[]>;
  submitFinal(drawingId: DrawingId, expectedRevision: number): Promise<FrozenDrawingRef>;
}
