import assert from "node:assert/strict";
import { test } from "node:test";
import { bindExternalInputGuard, hasExternalImageOrFile } from "../src/external-input-guard.ts";

test("file and image metadata are rejected while internal text remains available", () => {
  assert.equal(hasExternalImageOrFile({ types: ["Files"] }), true);
  assert.equal(hasExternalImageOrFile({ types: ["image/png"] }), true);
  assert.equal(hasExternalImageOrFile({ types: [], items: [{ kind: "file", type: "" }] }), true);
  assert.equal(hasExternalImageOrFile({ types: ["text/plain"] }), false);
  assert.equal(hasExternalImageOrFile(null), false);
});

test("guard blocks image paste and file drops and removes its listeners", () => {
  const listeners = new Map<string, (event: never) => void>();
  const root = {
    addEventListener(type: string, fn: (event: never) => void) { listeners.set(type, fn); },
    removeEventListener(type: string) { listeners.delete(type); },
  };
  const guard = bindExternalInputGuard(root as unknown as HTMLElement);
  let blocked = 0;
  const event = { preventDefault() { blocked++; }, stopImmediatePropagation() {}, clipboardData: { types: ["image/png"] },
    dataTransfer: { types: ["Files"], dropEffect: "" } };
  listeners.get("paste")?.(event as never);
  listeners.get("drop")?.(event as never);
  assert.equal(blocked, 2);
  assert.equal(event.dataTransfer.dropEffect, "none");
  listeners.get("dragover")?.({ ...event, dataTransfer: { types: ["text/plain"] } } as never);
  assert.equal(blocked, 2);
  guard.destroy();
  assert.equal(listeners.size, 0);
});
