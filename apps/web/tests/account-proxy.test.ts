import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createAccountProxy } from "../src/account-proxy.ts";

test("local account proxy confines origins, cookies and routes", async () => {
  const seen: { cookie: string | undefined; origin: string | undefined; url: string | undefined }[] = [];
  const upstream = createServer((req, res) => {
    seen.push({ cookie: req.headers.cookie, origin: req.headers.origin, url: req.url });
    res.setHeader("set-cookie", `jb-account=${"a".repeat(43)}; Path=/account; HttpOnly; SameSite=Lax`);
    res.end("{}");
  }).listen(0, "127.0.0.1");
  const web = createServer();
  try {
    await once(upstream, "listening");
    web.listen(0, "127.0.0.1");
    await once(web, "listening");
    const a = upstream.address();
    const b = web.address();
    assert.ok(a && typeof a !== "string" && b && typeof b !== "string");
    const origin = `http://127.0.0.1:${b.port}`;
    const proxy = createAccountProxy(origin, `http://127.0.0.1:${a.port}`);
    web.on("request", (req, res) => { void proxy(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
    const cookie = `jb-account=${"a".repeat(43)}; unrelated=secret`;
    const post = (from: string) => fetch(`${origin}/account/sign-out`, {
      method: "POST", headers: { origin: from, cookie, "content-type": "application/json" }, body: '{"scope":"local"}',
    });
    assert.equal((await post("http://evil.test")).status, 403);
    const result = await post(origin);
    assert.equal(result.status, 200);
    assert.match(result.headers.get("set-cookie") ?? "", /HttpOnly/);
    assert.deepEqual(seen, [{ cookie: `jb-account=${"a".repeat(43)}`, origin, url: "/account/sign-out" }]);
    assert.equal((await fetch(`${origin}/account/other`)).status, 404);
    assert.throws(() => createAccountProxy(origin, "https://example.com"));
  } finally { web.close(); upstream.close(); }
});
