import assert from "node:assert/strict";
import { test } from "node:test";
import { bindReadonlyCanvas } from "../src/readonly-canvas.ts";

test("D02 readonly canvas coalesces rendering and switches source without input", () => {
  let next = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const view = {
    requestAnimationFrame(callback: FrameRequestCallback) {
      frames.set(++next, callback);
      return next;
    },
    cancelAnimationFrame(id: number) { frames.delete(id); },
  };
  const context = {} as CanvasRenderingContext2D;
  const canvas = {
    width: 0, height: 0, ownerDocument: { defaultView: view },
    getContext: () => context,
    addEventListener() { throw Error("unexpectedInputListener"); },
  } as unknown as HTMLCanvasElement;
  const calls: string[] = [];
  const source = (name: string, width: number) => ({
    getDocumentMeta: () => ({ width, height: 10 }),
    render(target: CanvasRenderingContext2D) {
      assert.equal(target, context);
      calls.push(name);
    },
  });
  function flush() {
    const pending = [...frames.values()];
    frames.clear();
    for (const callback of pending) callback(0);
  }
  const binding = bindReadonlyCanvas(canvas, source("first", 20));
  binding.refresh();
  assert.equal(frames.size, 1);
  flush();
  assert.deepEqual(calls, ["first"]);
  assert.equal(canvas.width, 20);
  assert.equal(canvas.height, 10);
  binding.setSource(source("second", 30));
  flush();
  assert.equal(canvas.width, 30);
  assert.deepEqual(calls, ["first", "second"]);
  binding.refresh();
  binding.destroy();
  binding.refresh();
  assert.equal(frames.size, 0);
  flush();
  assert.deepEqual(calls, ["first", "second"]);
});

test("D02 readonly canvas reports unavailable context or window", () => {
  const source = { getDocumentMeta: () => ({ width: 1, height: 1 }), render() {} };
  for (const canvas of [
    { getContext: () => null, ownerDocument: { defaultView: {} } },
    { getContext: () => ({}), ownerDocument: { defaultView: null } },
  ]) assert.throws(() => bindReadonlyCanvas(canvas as unknown as HTMLCanvasElement, source), /canvasUnavailable/);
});
