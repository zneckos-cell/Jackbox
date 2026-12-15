import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountId, PrivateProfile, type Profiles } from "@jackbox/types";
import { createProfileFlow } from "../src/profile-flow.ts";

const initial: PrivateProfile = {
  accountId: AccountId.parse("00000000-0000-4000-8000-000000000001"),
  profile: { nickname: "Artist" },
  locale: "sv",
  sound: true,
  drawingMode: "simple",
};

function fixture(overrides: Partial<Profiles> = {}) {
  const updates: Omit<PrivateProfile, "accountId">[] = [];
  const gateway: Profiles = {
    async getMine() { return structuredClone(initial); },
    async updateMine(changes) {
      updates.push(changes);
      return { accountId: initial.accountId, ...changes };
    },
    ...overrides,
  };
  return { flow: createProfileFlow(gateway), updates };
}

test("A04 loads private settings and saves validated edits", async () => {
  const { flow, updates } = fixture();
  assert.equal(await flow.save({ sound: false }), false);
  assert.equal(await flow.load(), true);
  const copy = flow.getState().profile;
  assert.ok(copy?.profile);
  copy.profile.nickname = "Changed locally";
  assert.equal(flow.getState().profile?.profile?.nickname, "Artist");
  assert.equal(await flow.save({ nickname: "Painter", locale: "en", sound: false }), true);
  assert.equal(flow.getState().profile?.profile?.nickname, "Painter");
  assert.equal(flow.getState().profile?.sound, false);
  assert.equal(updates.length, 1);
  assert.equal("accountId" in (updates[0] ?? {}), false);
  assert.equal(await flow.save({ nickname: "" }), false);
  assert.equal(flow.getState().error, "invalid");
  assert.equal(updates.length, 1);
  assert.equal(await flow.save({ nickname: null }), true);
  assert.equal(flow.getState().profile?.profile, undefined);
});

test("A04 rejects mismatched account responses and clears stale private data", async () => {
  const { flow } = fixture({
    async updateMine(changes) {
      return { ...changes, accountId: AccountId.parse("00000000-0000-4000-8000-000000000002") };
    },
  });
  await flow.load();
  assert.equal(await flow.save({ sound: false }), false);
  assert.equal(flow.getState().error, "save");
  assert.equal(flow.getState().profile, null);
});

test("A04 serializes requests and hides gateway errors", async () => {
  let finish: (profile: PrivateProfile) => void = () => { throw Error("missing"); };
  const { flow } = fixture({ getMine: () => new Promise((resolve) => { finish = resolve; }) });
  const loading = flow.load();
  assert.equal(flow.getState().pending, true);
  assert.equal(await flow.load(), false);
  assert.equal(await flow.save({ sound: false }), false);
  finish(initial);
  assert.equal(await loading, true);
  const failed = fixture({ async getMine() { throw Error("private detail"); } }).flow;
  assert.equal(await failed.load(), false);
  assert.equal(failed.getState().error, "load");
  assert.equal(JSON.stringify(failed.getState()).includes("private detail"), false);
});

test("A04 clears previously loaded private data when a later load fails", async () => {
  let first = true;
  const { flow } = fixture({
    async getMine() {
      if (!first) throw Error("session ended");
      first = false;
      return initial;
    },
  });
  await flow.load();
  const reloading = flow.load();
  assert.equal(flow.getState().profile, null);
  assert.equal(await reloading, false);
  assert.equal(flow.getState().profile, null);
  assert.equal(await flow.save({ sound: false }), false);
});

test("A04 preserves the avatar when changing a nickname", async () => {
  const parsed = PrivateProfile.parse({
    ...initial,
    profile: { nickname: "Artist", avatarRef: "00000000-0000-4000-8000-000000000003" },
  });
  const avatarRef = parsed.profile?.avatarRef;
  assert.ok(avatarRef);
  const { flow } = fixture({
    async getMine() { return { ...initial, profile: { nickname: "Artist", avatarRef } }; },
  });
  await flow.load();
  assert.equal(await flow.save({ nickname: "Painter" }), true);
  assert.deepEqual(flow.getState().profile?.profile, { nickname: "Painter", avatarRef });
  assert.equal(await flow.save({ nickname: null }), false);
  assert.equal(flow.getState().error, "invalid");
  assert.equal(flow.getState().profile?.profile?.avatarRef, avatarRef);
});
