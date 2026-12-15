import assert from "node:assert/strict";
import { test } from "node:test";
import { bindStudioNavigation } from "../src/studio-navigation.ts";

test("studio navigation warns only for dirty drawings and removes its listener", () => {
  const target = new EventTarget();
  const guard = bindStudioNavigation(target);
  const unload = () => {
    const event = new Event("beforeunload", { cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(unload(), false);
  guard.markDirty();
  assert.equal(unload(), true);
  guard.allowNavigation();
  assert.equal(unload(), false);
  guard.destroy();
});

test("saved drafts stop warning and later edits warn again", () => {
  const target = new EventTarget();
  const guard = bindStudioNavigation(target);
  const unload = () => {
    const event = new Event("beforeunload", { cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  guard.markDirty();
  assert.equal(unload(), true);
  guard.markClean();
  assert.equal(unload(), false);
  guard.markDirty();
  assert.equal(unload(), true);
  guard.destroy();
});

test("destroy removes the warning for a dirty drawing", () => {
  const target = new EventTarget();
  const guard = bindStudioNavigation(target);
  guard.markDirty();
  guard.destroy();
  const event = new Event("beforeunload", { cancelable: true });
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
});
