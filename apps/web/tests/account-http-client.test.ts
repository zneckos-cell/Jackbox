import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountId, GuestId } from "@jackbox/types";
import { createAccountHttpClient } from "../src/account-http-client.ts";

const accountId = AccountId.parse("00000000-0000-4000-8000-000000000001");
const subject = { kind: "account" as const, accountId };
const guest = { kind: "guest" as const, guestId: GuestId.parse("00000000-0000-4000-8000-000000000002") };
const profile = { accountId, locale: "sv" as const, sound: true, drawingMode: "simple" as const };

test("account HTTP client uses same-origin requests and validates responses", async () => {
  const calls: [string, RequestInit | undefined][] = [];
  const request: typeof fetch = async (input, init) => {
    const path = String(input);
    calls.push([path, init]);
    return Response.json(path.endsWith("sign-in") || path.endsWith("session") ? { subject } :
      path.endsWith("profile") ? { profile } : {});
  };
  const { auth, profiles, security } = createAccountHttpClient(async () => guest, request);
  assert.deepEqual(await auth.startGuest(), guest);
  assert.deepEqual(await auth.signIn("email", "password", true), subject);
  assert.deepEqual(await auth.resumeSession(), subject);
  await auth.signUp("email", "password");
  await auth.resetPassword("email");
  await auth.completeVerification("code");
  await auth.completePasswordReset("code", "new password");
  await auth.signOut("all");
  assert.deepEqual(await profiles.getMine(), profile);
  const { accountId: _id, ...changes } = profile;
  assert.deepEqual(await profiles.updateMine(changes), profile);
  await security.changePassword("old", "new");
  assert.deepEqual(calls.map(([path]) => path), ["sign-in", "session", "sign-up", "reset", "verify",
    "complete-reset", "sign-out", "profile", "profile", "change-password"].map((path) => `/account/${path}`));
  assert.ok(calls.every(([, init]) => init?.credentials === "same-origin" && init.cache === "no-store" && init.redirect === "error"));
  assert.equal(calls[0]?.[1]?.body, JSON.stringify({ email: "email", password: "password", remember: true }));
});

test("account HTTP client rejects invalid identities, responses and network errors", async () => {
  let response = Response.json({ subject: guest });
  const request: typeof fetch = async () => response;
  const { auth, profiles } = createAccountHttpClient(async () => subject, request);
  await assert.rejects(auth.startGuest(), /guestUnavailable/);
  await assert.rejects(auth.resumeSession(), /accountUnavailable/);
  response = Response.json({ subject: null });
  assert.equal(await auth.resumeSession(), null);
  response = Response.json({ subject, extra: true });
  await assert.rejects(auth.signIn("email", "secret", false), /accountUnavailable/);
  response = Response.json({ profile: { ...profile, accountId: "invalid" } });
  await assert.rejects(profiles.getMine());
  response = new Response("sensitive provider error", { status: 500 });
  await assert.rejects(auth.resetPassword("email"), /^Error: accountUnavailable$/);
  await assert.rejects(auth.upgradeGuest("email", "secret"), /guestLinkUnsupported/);
});
