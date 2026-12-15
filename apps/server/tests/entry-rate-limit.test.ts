import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { EntryRateLimiter } from "../src/entry-rate-limit.ts";
import { createApi } from "../src/http.ts";
import { GuestIdentity } from "../src/identity.ts";

test("entry windows are independent, expire and remain bounded", () => {
  let now = 1000;
  const limits = new EntryRateLimiter({ guest: 2, join: 1 }, 5000, 2, () => now);
  assert.equal(limits.check("guest", "a"), null);
  assert.equal(limits.check("guest", "a"), null);
  assert.equal(limits.check("guest", "a"), 5);
  assert.equal(limits.check("join", "a"), null);
  assert.equal(limits.check("join", "a"), 5);
  assert.equal(limits.check("guest", "b"), 5);
  now += 5000;
  assert.equal(limits.check("guest", "b"), null);
  assert.equal(limits.check("join", "a"), null);
});

test("guest issuance and room joins throttle the socket address, ignoring forwarded headers", async () => {
  const identity = new GuestIdentity("x".repeat(32));
  const limits = new EntryRateLimiter({ guest: 1, join: 1 });
  let joins = 0;
  const server = createApi(identity, async () => { joins++; return { ok: true }; }, undefined, undefined, limits);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(`${url}/guest`, { method: "POST" })).status, 200);
    const limited = await fetch(`${url}/guest`, { method: "POST", headers: { "x-forwarded-for": "192.0.2.1" } });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
    const join = () => fetch(`${url}/commands`, { method: "POST", headers: {
      authorization: `Bearer ${identity.issue()}`, "content-type": "application/json", "x-forwarded-for": randomUUID(),
    }, body: JSON.stringify({ schemaVersion: 1, commandId: randomUUID(), kind: "join", payload: { code: "ABC238", nickname: "Guest" } }) });
    assert.equal((await join()).status, 200);
    assert.equal((await join()).status, 429);
    assert.equal(joins, 1);
  } finally { server.close(); }
});
