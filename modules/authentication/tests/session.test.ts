import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeClock } from "@jackbox/types/testing";
import { createAuthFixture } from "../src/testing.ts";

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
