import assert from "node:assert/strict";
import { test } from "node:test";
import { createFilterSession, type FilterSessionContext, type FilterSessionSettings } from "../src/filter-session.ts";

function fixture() {
  let context: FilterSessionContext = { target: "layer-a", revision: 1, availability: "available" };
  const previews: FilterSessionSettings[] = [];
  let cancels = 0, refreshes = 0, commits = 0;
  let previewOk = true, commitOk = true;
  let duringCommit = () => {};
  const session = createFilterSession({
    getContext: () => context,
    getSettings: () => ({ preset: "sepia", intensity: 0.5 }),
    preview(settings) { previews.push(settings); return { ok: previewOk }; },
    cancel() { cancels++; },
    commit() { commits++; duringCommit(); return { ok: commitOk }; },
    refresh() { refreshes++; },
  });
  return {
    session, previews,
    context(next: FilterSessionContext) { context = next; },
    failures(preview: boolean, commit: boolean) { previewOk = !preview; commitOk = !commit; },
    onCommit(callback: () => void) { duringCommit = callback; },
    counts: () => ({ cancels, refreshes, commits }),
  };
}

test("preview is invalidated by revision, target and availability changes", () => {
  for (const context of [
    { target: "layer-a", revision: 2, availability: "available" },
    { target: "layer-b", revision: 1, availability: "available" },
    { target: "layer-a", revision: 1, availability: "locked" },
    { target: "layer-a", revision: 1, availability: "hidden" },
  ] as const) {
    const f = fixture();
    assert.equal(f.session.preview(), true);
    assert.deepEqual(f.previews, [{ target: "layer-a", preset: "sepia", intensity: 0.5 }]);
    f.context(context);
    f.session.sync();
    assert.equal(f.session.getTarget(), undefined);
    assert.equal(f.session.getMessage(), "stale");
    assert.equal(f.session.commit(), false);
    assert.equal(f.counts().commits, 0);
  }
});

test("unavailable targets and failures cannot commit", () => {
  const f = fixture();
  f.context({ target: "a", revision: 0, availability: "hidden" });
  assert.equal(f.session.preview(), false);
  assert.equal(f.session.getMessage(), "hidden");
  f.context({ target: "a", revision: 0, availability: "available" });
  f.failures(true, false);
  assert.equal(f.session.preview(), false);
  assert.equal(f.session.getMessage(), "failed");
  f.failures(false, true);
  assert.equal(f.session.preview(), true);
  assert.equal(f.session.commit(), false);
  assert.equal(f.session.getMessage(), "failed");
  assert.equal(f.session.getTarget(), undefined);
});

test("synchronous operation reset and inactive reset preserve host control", () => {
  const f = fixture();
  f.session.preview();
  f.onCommit(() => f.session.reset("applied", false, false));
  assert.equal(f.session.commit(), true);
  assert.equal(f.session.getMessage(), "applied");
  assert.equal(f.session.getTarget(), undefined);
  const before = f.counts();
  f.session.reset("cancelled", false, false);
  assert.deepEqual(f.counts(), before);
});
