import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { createAccountProxy } from "../src/account-proxy.ts";

test("sound profile requests require the current account and fail closed after sign-out", async () => {
  const accountId = "00000000-0000-4000-8000-000000000001";
  const otherId = "00000000-0000-4000-8000-000000000002";
  let signedIn = true;
  let profileCalls = 0;
  const upstream: typeof fetch = async (url) => {
    if (new URL(String(url)).pathname === "/account/session")
      return Response.json({ subject: signedIn ? { kind: "account", accountId } : null });
    profileCalls++;
    return Response.json({ profile: { sound: true } });
  };
  const server = createServer().listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;
    const proxy = createAccountProxy(origin, "http://127.0.0.1:3001", upstream);
    server.on("request", (req, res) => { void proxy(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
    const profile = (id: string) => fetch(`${origin}/account/profile`, {
      headers: { cookie: `jb-account=${"a".repeat(43)}`, "x-jackbox-account-id": id },
    });
    assert.equal((await profile(otherId)).status, 409);
    assert.equal(profileCalls, 0);
    assert.deepEqual(await (await profile(accountId)).json(), { profile: { sound: true } });
    signedIn = false;
    assert.equal((await profile(accountId)).status, 409);
    assert.equal(profileCalls, 1);
  } finally { server.close(); }
});
