import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrivateProfile } from "@jackbox/types";
import { createPrivateProfiles, type ProfileStore } from "../src/index.ts";

const profile = (accountId = randomUUID()) => PrivateProfile.parse({
  accountId, profile: { nickname: "Example" }, locale: "sv", sound: true, drawingMode: "simple",
});

test("private profiles resolve the current account for each operation", async () => {
  const first = profile();
  const second = profile();
  const rows = new Map([[first.accountId, first], [second.accountId, second]]);
  let subject: unknown = { kind: "account", accountId: first.accountId };
  const store: ProfileStore = {
    async read(id) { return rows.get(id); },
    async write(id, changes) {
      const updated = { ...changes, accountId: id };
      rows.set(id, updated);
      return updated;
    },
  };
  const profiles = createPrivateProfiles(async () => subject, store);
  assert.deepEqual(await profiles.getMine(), first);
  const { accountId: _id, ...changes } = first;
  const updated = await profiles.updateMine({ ...changes, locale: "en" });
  assert.equal(updated.locale, "en");
  assert.deepEqual(rows.get(second.accountId), second);
  await assert.rejects(profiles.updateMine({ ...changes, accountId: second.accountId } as never));
  await assert.rejects(profiles.updateMine({ ...changes, locale: "xx" } as never));
  subject = { kind: "guest", guestId: randomUUID() };
  await assert.rejects(profiles.getMine(), /profileDenied/);
  await assert.rejects(profiles.updateMine(changes), /profileDenied/);
  subject = { kind: "account", accountId: second.accountId };
  assert.deepEqual(await profiles.getMine(), second);
});

test("foreign or malformed storage responses are never returned", async () => {
  const first = profile();
  const foreign = profile();
  const profiles = createPrivateProfiles(async () => ({ kind: "account", accountId: first.accountId }), {
    async read() { return foreign; },
    async write() { return foreign; },
  });
  await assert.rejects(profiles.getMine(), /profileDenied/);
  const { accountId: _id, ...changes } = first;
  await assert.rejects(profiles.updateMine(changes), /profileDenied/);
  const malformed = createPrivateProfiles(async () => null, {
    async read() { throw Error("unexpectedRead"); },
    async write() { throw Error("unexpectedWrite"); },
  });
  await assert.rejects(malformed.getMine(), /profileDenied/);
});
