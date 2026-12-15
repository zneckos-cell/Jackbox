type EntryKind = "guest" | "join";
type Window = { count: number; expires: number };

// Process-local protection for the loopback server. Forwarded headers are deliberately ignored.
export class EntryRateLimiter {
  private readonly windows = new Map<string, Window>();
  private readonly limits: Record<EntryKind, number>;
  private readonly durationMs: number;
  private readonly capacity: number;
  private readonly now: () => number;
  constructor(
    limits: Record<EntryKind, number> = { guest: 120, join: 30 },
    durationMs = 60_000,
    capacity = 4096,
    now: () => number = Date.now,
  ) {
    if (Object.values(limits).some((n) => !Number.isSafeInteger(n) || n < 1) ||
      !Number.isSafeInteger(durationMs) || durationMs < 1 || !Number.isSafeInteger(capacity) || capacity < 1)
      throw new Error("invalidRateLimit");
    this.limits = { ...limits };
    this.durationMs = durationMs;
    this.capacity = capacity;
    this.now = now;
  }

  // Return a Retry-After value in seconds when the request must be rejected.
  check(kind: EntryKind, address: string | undefined): number | null {
    const now = this.now();
    const key = `${kind}:${address ?? "unknown"}`;
    let window = this.windows.get(key);
    if (window && window.expires <= now) { this.windows.delete(key); window = undefined; }
    if (!window) {
      if (this.windows.size >= this.capacity) {
        for (const [id, item] of this.windows) if (item.expires <= now) this.windows.delete(id);
        if (this.windows.size >= this.capacity) return Math.ceil(this.durationMs / 1000);
      }
      this.windows.set(key, { count: 1, expires: now + this.durationMs });
      return null;
    }
    if (window.count >= this.limits[kind]) return Math.max(1, Math.ceil((window.expires - now) / 1000));
    window.count++;
    return null;
  }
}
