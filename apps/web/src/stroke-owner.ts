export type StrokeOwner = { id: string; release(): void };

// Only one tab owns stroke checkpoints for a drawing at a time.
export async function acquireStrokeOwner(scope: string, drawingId: string): Promise<StrokeOwner | null> {
  if (!navigator.locks) return null;
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    void navigator.locks.request(`jackbox:stroke-owner:${scope}:${drawingId}`, { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(null); return; }
      resolve({ id, release });
      return held;
    }).catch(() => resolve(null));
  });
}
