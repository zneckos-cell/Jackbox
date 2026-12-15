import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { createApi } from "../src/http.ts";
import { GuestIdentity } from "../src/identity.ts";

test("local HTTP issues guest identity and rejects unauthenticated commands", async () => {
  const identity = new GuestIdentity("x".repeat(32));
  const server = createApi(identity);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(`${url}/health`)).status, 200);
    assert.equal((await fetch(`${url}/commands`, { method: "POST" })).status, 401);
    assert.equal((await fetch(`${url}/guest`, { method: "POST", headers: { origin: "https://example.com" } })).status, 403);
    const response = await fetch(`${url}/guest`, { method: "POST" });
    const data = await response.json() as { token: string };
    assert.ok(identity.verify(data.token));
  } finally { server.close(); }
});

test("drawing endpoints require identity and return only handler output", async () => {
  const identity = new GuestIdentity("x".repeat(32));
  const server = createApi(identity, undefined, undefined, {
    async write(subject, id, body) { return { subject, id, body }; },
    async image() { return Uint8Array.from([137, 80, 78, 71]); },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  const headers = { authorization: `Bearer ${identity.issue()}`, "content-type": "application/json" };
  try {
    assert.equal((await fetch(`${url}/images/test`)).status, 401);
    const response = await fetch(`${url}/drawings/test`, { method: "POST", headers, body: '{"value":1}' });
    assert.equal(response.status, 200);
    const result = await response.json() as { id: string; body: unknown };
    assert.equal(result.id, "test");
    assert.deepEqual(result.body, { value: 1 });
    const image = await fetch(`${url}/images/test`, { headers });
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.deepEqual(new Uint8Array(await image.arrayBuffer()), Uint8Array.from([137, 80, 78, 71]));
  } finally { server.close(); }
});
