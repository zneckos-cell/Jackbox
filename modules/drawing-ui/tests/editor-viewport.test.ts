import assert from "node:assert/strict";
import { test } from "node:test";
import { bindEditorViewport, type EditorViewport } from "../src/editor-viewport.ts";

test("viewport releases listeners if its initial refresh fails", () => {
  const button = Object.assign(new EventTarget(), { disabled: false });
  let reads = 0;
  assert.throws(() => bindEditorViewport({
    viewport: {
      getViewport() { reads++; throw Error("unavailable"); },
      setViewport() {},
    },
    zoom: button as unknown as HTMLInputElement,
    output: { value: "" } as HTMLOutputElement,
    zoomIn: button as unknown as HTMLButtonElement, zoomOut: button as unknown as HTMLButtonElement,
    panUp: button as unknown as HTMLButtonElement, panDown: button as unknown as HTMLButtonElement,
    panLeft: button as unknown as HTMLButtonElement, panRight: button as unknown as HTMLButtonElement,
    reset: button as unknown as HTMLButtonElement,
  }), /unavailable/);
  button.dispatchEvent(new Event("click"));
  button.dispatchEvent(new Event("input"));
  assert.equal(reads, 1);
});

function fixture(wheelTarget?: HTMLCanvasElement) {
  let state: EditorViewport = { zoom: 1, x: 0, y: 0 };
  const viewport = {
    getViewport: () => ({ ...state }),
    setViewport(next: EditorViewport) {
      const zoom = Math.min(16, Math.max(1, next.zoom));
      const limit = 1 - 1 / zoom;
      state = { zoom, x: Math.min(limit, Math.max(0, next.x)), y: Math.min(limit, Math.max(0, next.y)) };
    },
  };
  const button = () => Object.assign(new EventTarget(), { disabled: false }) as unknown as HTMLButtonElement;
  const zoom = Object.assign(new EventTarget(), { value: "100", valueAsNumber: 100 }) as unknown as HTMLInputElement;
  const output = { value: "" } as HTMLOutputElement;
  const buttons = { zoomIn: button(), zoomOut: button(), panUp: button(), panDown: button(), panLeft: button(), panRight: button(), reset: button() };
  const controller = bindEditorViewport({ viewport, zoom, output, ...buttons, ...(wheelTarget ? { wheelTarget } : {}) });
  const click = (button: HTMLButtonElement) => button.dispatchEvent(new Event("click"));
  return { viewport, zoom, output, buttons, controller, click };
}

test("D02 viewport controls preserve center, pan within bounds and reset", () => {
  const { viewport, zoom, output, buttons, controller, click } = fixture();
  assert.equal(output.value, "100%");
  assert.ok(buttons.zoomOut.disabled && buttons.panRight.disabled && buttons.reset.disabled);
  for (let i = 0; i < 4; i++) click(buttons.zoomIn);
  assert.equal(output.value, "200%");
  assert.equal(zoom.value, "200");
  assert.deepEqual(viewport.getViewport(), { zoom: 2, x: 0.25, y: 0.25 });
  for (let i = 0; i < 10; i++) click(buttons.panRight);
  assert.equal(viewport.getViewport().x, 0.5);
  assert.ok(buttons.panRight.disabled);
  click(buttons.reset);
  assert.deepEqual(viewport.getViewport(), { zoom: 1, x: 0, y: 0 });
  assert.ok(buttons.reset.disabled);
  controller.destroy();
  click(buttons.zoomIn);
  assert.equal(viewport.getViewport().zoom, 1);
});

test("D02 Ctrl wheel zoom anchors at pointer, respects limits and leaves normal scroll free", () => {
  const target = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 100 }),
  });
  const { viewport, output, controller } = fixture(target as unknown as HTMLCanvasElement);
  function wheel(props: Record<string, unknown> = {}) {
    const event = Object.assign(new Event("wheel", { cancelable: true }), {
      ctrlKey: true, altKey: false, metaKey: false, clientX: 60, clientY: 45,
      deltaY: -100, deltaMode: 0, ...props,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  assert.equal(wheel({ ctrlKey: false }), false);
  assert.equal(wheel({ clientX: 500 }), false);
  assert.equal(wheel({ altKey: true }), false);
  assert.equal(wheel(), true);
  const current = viewport.getViewport();
  assert.ok(current.zoom > 1);
  assert.ok(Math.abs(current.x + 0.25 / current.zoom - 0.25) < 1e-9);
  assert.ok(Math.abs(current.y + 0.25 / current.zoom - 0.25) < 1e-9);
  for (let i = 0; i < 20; i++) wheel({ deltaMode: 1 });
  assert.equal(viewport.getViewport().zoom, 4);
  assert.equal(output.value, "400%");
  for (let i = 0; i < 20; i++) wheel({ deltaY: 1, deltaMode: 2 });
  assert.equal(viewport.getViewport().zoom, 1);
  controller.destroy();
  assert.equal(wheel(), false);
});

test("D02 range input and external viewport changes update controls", () => {
  const { viewport, zoom, output, buttons, controller } = fixture();
  Object.assign(zoom, { valueAsNumber: 800 });
  zoom.dispatchEvent(new Event("input"));
  assert.equal(viewport.getViewport().zoom, 4);
  assert.equal(output.value, "400%");
  assert.ok(buttons.zoomIn.disabled);
  Object.assign(zoom, { valueAsNumber: Number.NaN });
  zoom.dispatchEvent(new Event("input"));
  assert.equal(viewport.getViewport().zoom, 4);
  viewport.setViewport({ zoom: 1, x: 0, y: 0 });
  controller.refresh();
  assert.equal(output.value, "100%");
  controller.destroy();
});
