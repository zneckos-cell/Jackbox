import assert from "node:assert/strict";
import { test } from "node:test";
import { startLocalDrawingRound } from "../src/drawing-round.ts";

function fixture(exportPNG: () => Promise<{ ok: true; value: Uint8Array } | { ok: false; code: string }>) {
  let disposals = 0;
  let listeners = 0;
  const engine = {
    exportPNG,
    onCommittedOperation() {
      listeners++;
      return () => { listeners--; };
    },
  };
  const button = () => Object.assign(new EventTarget(), { disabled: false }) as unknown as HTMLButtonElement;
  const round = startLocalDrawingRound({
    engine,
    session: {
      surface: {
        createView: () => ({
          getViewport: () => ({ zoom: 1, x: 0, y: 0 }),
          setViewport() {},
          refresh() {},
          dispose() { disposals++; },
        }),
        history: { undoButton: button(), redoButton: button(), undo() {}, redo() {} },
      },
    },
  });
  return { round, disposals: () => disposals, listeners: () => listeners };
}

test("finish closes input once and returns independent PNG copies", async () => {
  let exports = 0;
  const f = fixture(async () => { exports++; return { ok: true, value: new Uint8Array([1, 2]) }; });
  assert.equal(f.round.getState(), "editing");
  const [first, second] = await Promise.all([f.round.finish(), f.round.finish()]);
  assert.equal(f.round.getState(), "closed");
  assert.equal(f.disposals(), 1);
  assert.equal(f.listeners(), 0);
  assert.equal(exports, 1);
  first[0] = 9;
  assert.deepEqual([...second], [1, 2]);
  assert.deepEqual([...await f.round.finish()], [1, 2]);
  f.round.destroy();
  assert.equal(f.disposals(), 1);
});

test("export failure keeps input closed and permits retry", async () => {
  let attempts = 0;
  const f = fixture(async () => ++attempts === 1
    ? { ok: false, code: "exportFailed" }
    : { ok: true, value: new Uint8Array([3]) });
  await assert.rejects(f.round.finish(), /exportFailed/);
  assert.equal(f.round.getState(), "closed");
  assert.equal(f.disposals(), 1);
  assert.deepEqual([...await f.round.finish()], [3]);
  f.round.destroy();
});

test("finish starts the export before returning control to the caller", async () => {
  let value = 1;
  const f = fixture(async () => ({ ok: true, value: new Uint8Array([value]) }));
  const pending = f.round.finish();
  value = 2;
  assert.deepEqual([...await pending], [1]);
  f.round.destroy();
});

test("disposal prevents pending or future export results", async () => {
  let resolve: ((value: { ok: true; value: Uint8Array }) => void) | undefined;
  const f = fixture(() => new Promise((done) => { resolve = done; }));
  const pending = f.round.finish();
  await Promise.resolve();
  f.round.destroy();
  resolve?.({ ok: true, value: new Uint8Array([1]) });
  await assert.rejects(pending, /roundDisposed/);
  await assert.rejects(f.round.finish(), /roundDisposed/);
  assert.equal(f.disposals(), 1);
  assert.equal(f.listeners(), 0);
  const editing = fixture(async () => ({ ok: true, value: new Uint8Array() }));
  editing.round.destroy();
  assert.equal(editing.disposals(), 1);
});
