import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { AccountId } from "@jackbox/types";
import { GameIdentity, GuestIdentity, subjectFromKey } from "../src/identity.ts";

test("account game tokens bind to live sessions and remain distinct from guests", () => {
  const account = AccountId.parse(randomUUID());
  let live = true;
  let now = 100;
  const identity = new GameIdentity(new GuestIdentity("x".repeat(32)), (ref, id) => live && ref === "session" && id === account, () => now);
  assert.throws(() => identity.issueAccount("other", account));
  const token = identity.issueAccount("session", account);
  assert.equal(identity.issueAccount("session", account), token);
  assert.equal(identity.verify(token), `account:${account}`);
  assert.deepEqual(subjectFromKey(`account:${account}`), { kind: "account", accountId: account });
  assert.equal(identity.verify(`${token}x`), null);
  assert.equal(identity.verify(account), null);
  const guest = identity.verify(identity.issue());
  assert.ok(guest);
  assert.deepEqual(subjectFromKey(guest), { kind: "guest", guestId: guest });
  live = false;
  assert.equal(identity.verify(token), null);
  live = true;
  const next = identity.issueAccount("session", account);
  now += 86_400_000;
  assert.equal(identity.verify(next), null);
  assert.equal(identity.verify(guest), null);
});
