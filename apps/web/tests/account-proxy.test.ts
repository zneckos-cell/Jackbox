import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createAccountProxy } from "../src/account-proxy.ts";
import { LocalSessionCookie } from "../src/local-session-cookie.ts";

test("guest linking requires matching account, guest cookie and preview proof", async () => {
  const cookies = new LocalSessionCookie("k".repeat(32));
  const accountId = "00000000-0000-4000-8000-000000000001";
  const guest = { token: "signed-guest-token", csrf: "a".repeat(64), touched: Date.now() };
  const currentRooms = [{ roomCode: "ABC234" }];
  const sessions = [{ sessionId: "00000000-0000-4000-8000-000000000002", roomCode: "DEF567", drawings: 2 }];
  const calls: string[] = [];
  const upstream: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/account/session") return Response.json({ subject: { kind: "account", accountId } });
    calls.push(path);
    assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${guest.token}`);
    return Response.json(path.endsWith("/preview") ? { rooms: 2, drawings: 2, manifest: "c".repeat(64), currentRooms, sessions } : { linked: true });
  };
  const server = createServer().listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;
    const proxy = createAccountProxy(origin, "http://127.0.0.1:3001", upstream, cookies);
    server.on("request", (req, res) => { void proxy(req, res).then((ok) => { if (!ok) res.writeHead(404).end(); }); });
    const post = (path: string, body: object, id = accountId) => fetch(`${origin}/account/${path}`, {
      method: "POST", headers: { origin, "content-type": "application/json", "x-jackbox-account-id": id,
        cookie: `jb-account=${"b".repeat(43)}; jb_guest=${cookies.encode(guest)}` }, body: JSON.stringify(body),
    });
    assert.equal((await post("guest-link/preview", {}, "wrong")).status, 409);
    assert.equal((await post("guest-link", { confirm: true, proof: "wrong" })).status, 403);
    const preview = await post("guest-link/preview", {});
    const result = await preview.json() as { proof: string; manifest: string; currentRooms: unknown; sessions: unknown };
    const { proof, manifest } = result;
    assert.deepEqual(result.currentRooms, currentRooms);
    assert.deepEqual(result.sessions, sessions);
    assert.ok(proof);
    assert.equal((await post("guest-link", { confirm: true, proof, manifest: "d".repeat(64) })).status, 403);
    const linked = await post("guest-link", { confirm: true, proof, manifest });
    assert.equal(linked.status, 200);
    assert.match(linked.headers.get("set-cookie") ?? "", /jb_guest=;/);
    assert.deepEqual(calls, ["/account/guest-link/preview", "/account/guest-link"]);
  } finally { server.close(); }
});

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

test("game session exchange preserves only the same account room and clears on logout", async () => {
  const cookies = new LocalSessionCookie("s".repeat(32));
  const accountId = "00000000-0000-4000-8000-000000000001";
  const otherId = "00000000-0000-4000-8000-000000000002";
  const roomId = "00000000-0000-4000-8000-000000000003";
  let id = accountId;
  let token = `a.${"b".repeat(43)}`;
  const request: typeof fetch = async (input, init) => {
    assert.equal(new Headers(init?.headers).get("cookie"), `jb-account=${"a".repeat(43)}`);
    if (String(input).endsWith("/account/game-token")) return Response.json({ token, accountId: id });
    if (String(input).endsWith("/account/sign-out")) return Response.json({});
    throw Error("unexpected request");
  };
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const proxy = createAccountProxy(origin, "http://127.0.0.1:3001", request, cookies);
  server.on("request", (req, res) => { void proxy(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  const account = `jb-account=${"a".repeat(43)}`;
  const post = (path: string, local = "", from = origin) => fetch(`${origin}/account/${path}`, {
    method: "POST", headers: { origin: from, cookie: [account, local].filter(Boolean).join("; "), "content-type": "application/json" },
    body: "{}",
  });
  try {
    assert.equal((await post("game-session", "", "http://evil.test")).status, 403);
    const first = await post("game-session");
    assert.equal(await first.text(), "{}");
    const firstCookie = first.headers.getSetCookie()[0]?.split(";")[0];
    assert.ok(firstCookie);
    const state = cookies.decode(firstCookie);
    assert.ok(state);
    assert.equal(state.accountId, accountId);
    const inRoom = cookies.header({ ...state, roomId, playerId: roomId }).split(";")[0] ?? "";
    token = `a.${"c".repeat(43)}`;
    const resumed = await post("game-session", inRoom);
    const resumedCookie = resumed.headers.getSetCookie()[0]?.split(";")[0];
    assert.ok(resumedCookie);
    assert.equal(cookies.decode(resumedCookie)?.roomId, roomId);
    assert.equal(cookies.decode(resumedCookie)?.token, token);
    id = otherId;
    const switched = await post("game-session", resumedCookie);
    const switchedCookie = switched.headers.getSetCookie()[0]?.split(";")[0];
    assert.ok(switchedCookie);
    assert.equal(cookies.decode(switchedCookie)?.accountId, otherId);
    assert.equal(cookies.decode(switchedCookie)?.roomId, undefined);
    const logout = await post("sign-out", switchedCookie);
    assert.ok(logout.headers.getSetCookie().some((value) => value.startsWith("jb_local=;") && value.includes("Max-Age=0")));
  } finally { server.close(); }
});

test("account changes across tabs clear stale game identity without clearing on failed sign-in", async () => {
  const cookies = new LocalSessionCookie("s".repeat(32));
  const first = "00000000-0000-4000-8000-000000000001";
  const second = "00000000-0000-4000-8000-000000000002";
  let subject: { kind: string; accountId: string } | null = { kind: "account", accountId: first };
  let status = 200;
  const request: typeof fetch = async () => Response.json({ subject }, { status });
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const proxy = createAccountProxy(origin, "http://127.0.0.1:3001", request, cookies);
  server.on("request", (req, res) => { void proxy(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  const local = cookies.header({ accountId: first, token: `a.${"b".repeat(43)}`,
    csrf: "a".repeat(64), touched: Date.now() }).split(";")[0] ?? "";
  const call = (path: string, method: "GET" | "POST") => fetch(`${origin}/account/${path}`, {
    method, headers: { cookie: `${local}; jb-account=${"a".repeat(43)}`, origin, "content-type": "application/json",
      "x-jackbox-account-id": first },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
  const cleared = (response: Response) => response.headers.getSetCookie().some((value) =>
    value.startsWith("jb_local=;") && value.includes("Max-Age=0"));
  try {
    assert.equal(cleared(await call("sign-in", "POST")), false);
    status = 401;
    subject = { kind: "account", accountId: second };
    assert.equal(cleared(await call("sign-in", "POST")), false);
    status = 200;
    assert.equal(cleared(await call("sign-in", "POST")), true);
    assert.equal(cleared(await call("session", "GET")), true);
    subject = null;
    assert.equal(cleared(await call("session", "GET")), true);
    subject = { kind: "account", accountId: first };
    assert.equal(cleared(await call("change-password", "POST")), true);
  } finally { server.close(); }
});

test("private operations reject a different current account before forwarding", async () => {
  const first = "00000000-0000-4000-8000-000000000001";
  const second = "00000000-0000-4000-8000-000000000002";
  const forwarded: string[] = [];
  let current = second;
  const request: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    assert.equal(new Headers(init?.headers).get("cookie"), `jb-account=${"a".repeat(43)}`);
    if (path === "/account/session") return Response.json({ subject: { kind: "account", accountId: current } });
    forwarded.push(path);
    return Response.json({});
  };
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const proxy = createAccountProxy(origin, "http://127.0.0.1:3001", request);
  server.on("request", (req, res) => { void proxy(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); }); });
  const call = (path: string, expected: string, method: "GET" | "POST") => fetch(`${origin}/account/${path}`, {
    method, headers: { origin, cookie: `jb-account=${"a".repeat(43)}`, "content-type": "application/json",
      "x-jackbox-account-id": expected }, ...(method === "POST" ? { body: "{}" } : {}),
  });
  try {
    for (const [path, method] of [["profile", "GET"], ["profile", "POST"], ["change-password", "POST"], ["email-change", "POST"]] as const)
      assert.equal((await call(path, first, method)).status, 409);
    assert.deepEqual(forwarded, []);
    current = first;
    assert.equal((await call("profile", first, "POST")).status, 200);
    assert.deepEqual(forwarded, ["/account/profile"]);
  } finally { server.close(); }
});
