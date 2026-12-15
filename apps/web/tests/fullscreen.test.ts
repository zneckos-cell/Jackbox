import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { bindFullscreen, type FullscreenState } from "../src/fullscreen.ts";

function fixture(enabled = true, reject = false) {
  const doc = Object.assign(new EventTarget(), {
    fullscreenEnabled: enabled,
    fullscreenElement: null as unknown,
    async exitFullscreen() {
      doc.fullscreenElement = null;
      doc.dispatchEvent(new Event("fullscreenchange"));
    },
  });
  const element = {
    ownerDocument: doc,
    async requestFullscreen() {
      if (reject) throw Error("denied");
      doc.fullscreenElement = element;
      doc.dispatchEvent(new Event("fullscreenchange"));
    },
  };
  const button = new EventTarget();
  const states: FullscreenState[] = [];
  let errors = 0;
  const binding = bindFullscreen({
    element: element as unknown as HTMLElement,
    button: button as HTMLButtonElement,
    onState: (state) => states.push(state),
    onError: () => { errors++; },
  });
  return { doc, element, button, states, binding, errors: () => errors };
}

test("fullscreen toggles and observes external exits until disposed", async () => {
  const f = fixture();
  assert.deepEqual(f.states.at(-1), { active: false, available: true, pending: false });
  f.button.dispatchEvent(new Event("click"));
  await setImmediate();
  assert.equal(f.states.at(-1)?.active, true);
  f.button.dispatchEvent(new Event("click"));
  await setImmediate();
  assert.equal(f.states.at(-1)?.active, false);
  f.doc.fullscreenElement = f.element;
  f.doc.dispatchEvent(new Event("fullscreenchange"));
  assert.equal(f.states.at(-1)?.active, true);
  f.binding.destroy();
  const count = f.states.length;
  f.button.dispatchEvent(new Event("click"));
  f.doc.dispatchEvent(new Event("fullscreenchange"));
  assert.equal(f.states.length, count);
});

test("unsupported and denied requests report errors without entering fullscreen", async () => {
  for (const f of [fixture(false), fixture(true, true)]) {
    f.button.dispatchEvent(new Event("click"));
    await setImmediate();
    assert.equal(f.errors(), 1);
    assert.equal(f.states.at(-1)?.active, false);
    assert.equal(f.states.at(-1)?.pending, false);
    f.binding.destroy();
  }
});
