import { PreviewSegment, type DrawingId } from "@jackbox/types/drawing";
import type { SessionId } from "@jackbox/types";

type Segment = { value: PreviewSegment; expires: number };
// Ephemeral previews never participate in a final drawing or a score.
export class LivePreviews {
  private readonly entries = new Map<string, Segment[]>();
  private readonly rates = new Map<string, { start: number; count: number }>();
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }
  allowRequest(subject: string) {
    const now = this.now();
    for (const [key, rate] of this.rates) if (now - rate.start >= 1000) this.rates.delete(key);
    const rate = this.rates.get(subject) ?? { start: now, count: 0 };
    if (rate.count >= 20 || (!this.rates.has(subject) && this.rates.size >= 256)) return false;
    rate.count++;
    this.rates.set(subject, rate);
    return true;
  }
  private key(session: SessionId, drawing: DrawingId, phase: number) { return `${session}:${drawing}:${phase}`; }
  private prune() {
    const now = this.now();
    for (const [key, items] of this.entries) {
      const live = items.filter((item) => item.expires > now);
      if (live.length) this.entries.set(key, live);
      else this.entries.delete(key);
    }
  }
  // The caller must first authorize the writer, layer, phase, deadline and base revision.
  publish(session: SessionId, phase: number, raw: unknown) {
    const value = PreviewSegment.parse(raw);
    this.prune();
    const key = this.key(session, value.drawingId, phase);
    const items = this.entries.get(key) ?? [];
    const last = items.find((item) => item.value.opId === value.opId)?.value;
    if (last && value.sequence <= last.sequence) return false;
    if (!this.entries.has(key) && this.entries.size >= 256) return false;
    const next = items.filter((item) => item.value.opId !== value.opId);
    next.push({ value, expires: this.now() + 8000 });
    this.entries.set(key, next.slice(-128));
    return true;
  }
  read(session: SessionId, drawing: DrawingId, phase: number, revision: number) {
    this.prune();
    return (this.entries.get(this.key(session, drawing, phase)) ?? [])
      .filter((item) => item.value.baseRevision === revision).map((item) => item.value);
  }
}
