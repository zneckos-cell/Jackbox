import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeClock } from "@jackbox/types/testing";
import { createAuthFixture, type FixtureMessage } from "../src/testing.ts";

test("A01 guest resumes locally and a new device gets an independent identity", async () => {
  const device = createAuthFixture(new FakeClock());
  const a = device();
  assert.equal(await a.gateway.resumeSession(), null);
  const guest = await a.gateway.startGuest();
  assert.equal(guest.kind, "guest");
  assert.deepEqual(await a.gateway.startGuest(), guest);
  assert.deepEqual(await a.gateway.resumeSession(), guest);
  assert.notDeepEqual(await device().gateway.startGuest(), guest);
  a.restartBrowser();
  assert.equal(await a.gateway.resumeSession(), null);
});

test("A03 browser restart discards a non-remembered account", async () => {
  const { gateway, restartBrowser } = createAuthFixture(new FakeClock())();
  const account = await gateway.signIn("", "", false);
  assert.deepEqual(await gateway.resumeSession(), account);
  restartBrowser();
  assert.equal(await gateway.resumeSession(), null);
});

for (const remember of [true, false]) {
  test(`A03 absolute expiry, remember=${remember}`, async () => {
    const clock = new FakeClock(1234);
    const { gateway, restartBrowser } = createAuthFixture(clock)();
    const account = await gateway.signIn("", "", remember);
    clock.advance((remember ? 30 * 24 : 12) * 3600000 - 1);
    if (remember) restartBrowser();
    assert.deepEqual(await gateway.resumeSession(), account);
    clock.advance(1);
    assert.equal(await gateway.resumeSession(), null);
  });
}

test("A03 local logout, all devices logout and unrelated guest", async () => {
  const device = createAuthFixture(new FakeClock());
  const a = device().gateway,
    b = device().gateway,
    c = device().gateway;
  const guest = await c.startGuest();
  const account = await a.signIn("", "", true);
  assert.deepEqual(await b.signIn("", "", false), account);
  await a.signOut("local");
  assert.equal(await a.resumeSession(), null);
  assert.deepEqual(await b.resumeSession(), account);
  await a.signIn("", "", true);
  await b.signOut("all");
  assert.equal(await a.resumeSession(), null);
  assert.equal(await b.resumeSession(), null);
  assert.deepEqual(await c.resumeSession(), guest);
});

test("A03 expired session cannot revoke another device", async () => {
  const clock = new FakeClock();
  const device = createAuthFixture(clock);
  const a = device().gateway,
    b = device().gateway;
  await a.signIn("", "", false);
  const account = await b.signIn("", "", true);
  clock.advance(12 * 3600000);
  await a.signOut("all");
  assert.deepEqual(await b.resumeSession(), account);
});

test("A02/A05 mock refuses credentials and unsupported actions without changing the guest", async () => {
  const { gateway } = createAuthFixture(new FakeClock())();
  const guest = await gateway.startGuest();
  await assert.rejects(gateway.signIn("x", "", true), /fixtureOnly/);
  await assert.rejects(gateway.signIn("", "x", false), /fixtureOnly/);
  await assert.rejects(gateway.signUp("", ""), /unsupportedInMock/);
  await assert.rejects(gateway.resetPassword(""), /unsupportedInMock/);
  await assert.rejects(gateway.upgradeGuest("", ""), /unsupportedInMock/);
  assert.deepEqual(await gateway.resumeSession(), guest);
});

function scenario(registered = false) {
  const clock = new FakeClock();
  const messages: FixtureMessage[] = [];
  const device = createAuthFixture(clock, { registered, deliver: (message) => messages.push(message) });
  return { clock, device, messages };
}

test("A02 registration requires local confirmation and never upgrades the current guest", async () => {
  const { device, messages } = scenario();
  const gateway = device().gateway;
  const guest = await gateway.startGuest();
  await assert.rejects(gateway.signUp("", "x"), /fixtureOnly/);
  await assert.rejects(gateway.signUp("x", ""), /fixtureOnly/);
  assert.equal(messages.length, 0);
  await gateway.signUp("", "");
  await gateway.resetPassword("");
  assert.equal(messages.length, 1);
  await assert.rejects(gateway.signIn("", "", false), /unverifiedFixture/);
  const [message] = messages;
  assert.ok(message);
  assert.equal(message.kind, "verify");
  assert.equal(message.complete(), true);
  assert.equal(message.complete(), false);
  await gateway.signUp("", "");
  assert.equal(messages.length, 1);
  assert.deepEqual(await gateway.resumeSession(), guest);
  assert.equal((await device().gateway.signIn("", "", false)).kind, "account");
});

test("A02 only the latest local verification works and expires exactly at fifteen minutes", async () => {
  const { device, clock, messages } = scenario();
  const gateway = device().gateway;
  await gateway.signUp("", "");
  await gateway.signUp("", "");
  assert.equal(messages[0]?.complete(), false);
  clock.advance(15 * 60 * 1000);
  assert.equal(messages[1]?.complete(), false);
  await assert.rejects(gateway.signIn("", "", false), /unverifiedFixture/);
  await gateway.signUp("", "");
  clock.advance(15 * 60 * 1000 - 1);
  assert.equal(messages[2]?.complete(), true);
});

test("A02 unknown reset does nothing, completion revokes only the fixture account across devices", async () => {
  const { device, messages } = scenario(true);
  const a = device().gateway,
    b = device().gateway,
    c = device().gateway;
  const other = scenario(true).device().gateway;
  const unrelated = await other.signIn("", "", true);
  const guest = await c.startGuest();
  const account = await a.signIn("", "", false);
  await b.signIn("", "", true);
  assert.equal(await c.resetPassword("unknown"), undefined);
  assert.equal(messages.length, 0);
  assert.equal(await c.resetPassword(""), undefined);
  assert.equal(messages[0]?.kind, "reset");
  assert.deepEqual(await a.resumeSession(), account);
  assert.deepEqual(await b.resumeSession(), account);
  assert.equal(messages[0]?.complete(), true);
  assert.equal(await a.resumeSession(), null);
  assert.equal(await b.resumeSession(), null);
  assert.deepEqual(await c.resumeSession(), guest);
  assert.deepEqual(await other.resumeSession(), unrelated);
  await a.signIn("", "", false);
  assert.equal(messages[0]?.complete(), false);
  assert.deepEqual(await a.resumeSession(), account);
});

test("A02 superseded and expired resets leave the current session intact", async () => {
  const { device, clock, messages } = scenario(true);
  const gateway = device().gateway;
  const account = await gateway.signIn("", "", true);
  await gateway.resetPassword("");
  await gateway.resetPassword("");
  assert.equal(messages[0]?.complete(), false);
  clock.advance(15 * 60 * 1000);
  assert.equal(messages[1]?.complete(), false);
  assert.deepEqual(await gateway.resumeSession(), account);
});

test("A02 failed local delivery cannot be completed", async () => {
  const failed: FixtureMessage[] = [];
  const gateway = createAuthFixture(new FakeClock(), {
    registered: false,
    deliver(message) {
      failed.push(message);
      message.complete();
      throw Error("offline");
    },
  })().gateway;
  await assert.rejects(gateway.signUp("", ""), /fixtureDeliveryFailed/);
  assert.equal(failed[0]?.complete(), false);
  await assert.rejects(gateway.signIn("", "", false), /unverifiedFixture/);
});

test("verification and reset codes are purpose-bound and single-use", async () => {
  const { device, messages } = scenario();
  const gateway = device().gateway;
  await gateway.signUp("", "");
  const verify = messages[0];
  assert.ok(verify);
  await assert.rejects(gateway.completePasswordReset(verify.code, ""), /invalidReset/);
  await gateway.completeVerification(verify.code);
  await assert.rejects(gateway.completeVerification(verify.code), /invalidVerification/);
  assert.equal(await gateway.resumeSession(), null);
  await gateway.signIn("", "", true);
  await gateway.resetPassword("");
  const reset = messages[1];
  assert.ok(reset);
  await assert.rejects(gateway.completeVerification(reset.code), /invalidVerification/);
  await gateway.completePasswordReset(reset.code, "");
  assert.equal(await gateway.resumeSession(), null);
  await assert.rejects(gateway.completePasswordReset(reset.code, ""), /invalidReset/);
});

test("A02 asynchronous delivery failure cannot invalidate a newer verification", async () => {
  const messages: FixtureMessage[] = [];
  let rejectFirst: ((reason: Error) => void) | undefined;
  const gateway = createAuthFixture(new FakeClock(), {
    registered: false,
    deliver(message) {
      messages.push(message);
      if (messages.length === 1) return new Promise<void>((_resolve, reject) => { rejectFirst = reject; });
      return Promise.resolve();
    },
  })().gateway;
  const first = gateway.signUp("", "");
  assert.equal(messages[0]?.complete(), false);
  await gateway.signUp("", "");
  assert.ok(rejectFirst);
  rejectFirst(Error("offline"));
  await assert.rejects(first, /fixtureDeliveryFailed/);
  assert.equal(messages[0]?.complete(), false);
  assert.equal(messages[1]?.complete(), true);
  assert.equal((await gateway.signIn("", "", false)).kind, "account");
});
