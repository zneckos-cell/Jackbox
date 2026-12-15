import assert from "node:assert/strict";
import { test } from "node:test";
import { type AuthGateway, type Subject, AccountId, GuestId } from "@jackbox/types";
import { createAccountFlow } from "../src/account-flow.ts";

const account: Subject = { kind: "account", accountId: AccountId.parse("00000000-0000-4000-8000-000000000001") };
const guest: Subject = { kind: "guest", guestId: GuestId.parse("00000000-0000-4000-8000-000000000002") };

function fixture(overrides: Partial<AuthGateway> = {}) {
  const calls: unknown[][] = [];
  const gateway: AuthGateway = {
    async startGuest() { return guest; },
    async resumeSession() { return guest; },
    async signIn(email, password, remember) { calls.push(["signIn", email, password, remember]); return account; },
    async signUp() { calls.push(["signUp"]); },
    async resetPassword() { calls.push(["reset"]); },
    async completeVerification(code) { calls.push(["verify", code]); },
    async completePasswordReset(code, password) { calls.push(["completeReset", code, password]); },
    async signOut(scope) { calls.push(["signOut", scope]); },
    async upgradeGuest() { throw new Error("unsupported"); },
    ...overrides,
  };
  return { flow: createAccountFlow(gateway), calls };
}

test("A01/A03 resumes, signs in with remember and signs out with selected scope", async () => {
  const { flow, calls } = fixture();
  assert.equal(await flow.resume(), true);
  assert.deepEqual(flow.getState().subject, guest);
  assert.equal(await flow.signIn("example", "secret", true), true);
  assert.deepEqual(flow.getState().subject, account);
  assert.equal(JSON.stringify(flow.getState()).includes("secret"), false);
  assert.equal(await flow.signOut("all"), true);
  assert.equal(flow.getState().subject, null);
  assert.deepEqual(calls, [["signIn", "example", "secret", true], ["signOut", "all"]]);
});

test("verification and password completion keep secrets out of state", async () => {
  const { flow, calls } = fixture();
  await flow.startGuest();
  assert.equal(await flow.completeVerification("verify-secret"), true);
  assert.equal(flow.getState().notice, "verified");
  assert.equal(await flow.completePasswordReset("reset-secret", "new-secret"), true);
  assert.equal(flow.getState().notice, "passwordUpdated");
  assert.equal(JSON.stringify(flow.getState()).includes("secret"), false);
  assert.deepEqual(calls, [["verify", "verify-secret"], ["completeReset", "reset-secret", "new-secret"]]);
  const failed = fixture({ async completePasswordReset() { throw Error("sensitive"); } }).flow;
  assert.equal(await failed.completePasswordReset("code", "password"), false);
  assert.equal(failed.getState().error, "completeReset");
  assert.equal(JSON.stringify(failed.getState()).includes("sensitive"), false);
});

test("A02 requests verification and reset without changing the guest", async () => {
  const { flow } = fixture();
  await flow.startGuest();
  assert.equal(await flow.signUp("example", "secret"), true);
  assert.equal(flow.getState().notice, "verificationRequested");
  assert.deepEqual(flow.getState().subject, guest);
  assert.equal(await flow.resetPassword("example"), true);
  assert.equal(flow.getState().notice, "resetRequested");
  assert.deepEqual(flow.getState().subject, guest);
});

test("A03 keeps the previous subject on failure and does not expose gateway errors", async () => {
  const { flow } = fixture({ async signOut() { throw new Error("secret"); } });
  await flow.startGuest();
  assert.equal(await flow.signOut("local"), false);
  assert.deepEqual(flow.getState().subject, guest);
  assert.equal(flow.getState().error, "signOut");
  assert.equal(JSON.stringify(flow.getState()).includes("secret"), false);
});

test("A03 clears a previously authenticated identity during a failed session refresh", async () => {
  const { flow } = fixture({ async resumeSession() { throw Error("private detail"); } });
  await flow.signIn("example", "secret", false);
  assert.deepEqual(flow.getState().subject, account);
  const refreshing = flow.resume();
  assert.equal(flow.getState().subject, null);
  assert.equal(await refreshing, false);
  assert.equal(flow.getState().error, "resume");
  assert.equal(flow.getState().subject, null);
  assert.equal(JSON.stringify(flow.getState()).includes("private detail"), false);
});

test("account actions cannot race an unfinished gateway request", async () => {
  let finish: (subject: Subject) => void = () => { throw new Error("missing"); };
  const { flow, calls } = fixture({ signIn: () => new Promise((resolve) => { finish = resolve; }) });
  const pending = flow.signIn("example", "secret", false);
  assert.equal(flow.getState().pending, "signIn");
  assert.equal(await flow.signOut("all"), false);
  assert.deepEqual(calls, []);
  finish(account);
  assert.equal(await pending, true);
  assert.equal(flow.getState().pending, null);
  assert.deepEqual(flow.getState().subject, account);
});
