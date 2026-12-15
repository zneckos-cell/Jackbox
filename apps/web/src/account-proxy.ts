import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { LocalSessionCookie } from "./local-session-cookie.ts";

// Local, opt-in proxy. Only account routes and account cookies may reach the API.
export function createAccountProxy(browserOrigin: string, apiOrigin: string, request: typeof fetch = fetch,
  localCookies = new LocalSessionCookie(process.env.JACKBOX_WEB_SECRET)) {
  const browser = new URL(browserOrigin);
  const api = new URL(apiOrigin);
  const local = (url: URL) => ["http:", "https:"].includes(url.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.username && !url.password;
  if (!local(browser) || browser.origin !== browserOrigin || !local(api) || api.origin !== apiOrigin)
    throw Error("localAccountProxyRequired");
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (!/^\/account\/(sign-in|sign-up|reset|verify|complete-reset|sign-out|change-password|email-change|complete-email-change|session|profile|game-session)$/.test(req.url ?? "")) return false;
    res.setHeader("cache-control", "no-store");
    const reject = (status: number) => {
      res.writeHead(status, { "content-type": "application/json" }).end('{"error":"unavailable"}');
      return true;
    };
    if (req.headers.host !== browser.host || req.headers["sec-fetch-site"] === "cross-site" ||
      (req.headers.origin && req.headers.origin !== browserOrigin) || (req.method !== "GET" && req.method !== "POST") ||
      (req.method === "POST" && req.headers.origin !== browserOrigin)) return reject(403);
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      if (req.method === "POST") for await (const chunk of req) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += bytes.length;
        if (size > 8192) return reject(413);
        chunks.push(bytes);
      }
      const cookie = (req.headers.cookie ?? "").split(";").map((part) => part.trim())
        .filter((part) => /^jb-(account|verification|reset)=[A-Za-z0-9_-]{43}$/.test(part)).join("; ");
      if (req.url === "/account/profile" || req.url === "/account/change-password" || req.url === "/account/email-change") {
        const expected = req.headers["x-jackbox-account-id"];
        const accountCookie = cookie.split("; ").filter((part) => part.startsWith("jb-account=")).join("; ");
        if (typeof expected !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expected) || !accountCookie)
          return reject(409);
        const current = await request(`${api.origin}/account/session`, {
          method: "GET", redirect: "error", signal: AbortSignal.timeout(15_000), headers: { cookie: accountCookie },
        });
        if (!current.ok) return reject(current.status >= 500 ? 503 : 409);
        const identity = await current.json() as { subject?: { kind?: unknown; accountId?: unknown } | null };
        if (identity.subject?.kind !== "account" || identity.subject.accountId !== expected) return reject(409);
      }
      if (req.url === "/account/game-session") {
        if (req.method !== "POST" || !cookie || Buffer.concat(chunks).toString("utf8") !== "{}") return reject(403);
        const accountCookie = cookie.split("; ").filter((part) => part.startsWith("jb-account=")).join("; ");
        if (!accountCookie) return reject(403);
        const exchange = await request(`${api.origin}/account/game-token`, {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
          headers: { cookie: accountCookie, origin: browserOrigin, "content-type": "application/json" }, body: "{}",
        });
        if (!exchange.ok) return reject(exchange.status >= 500 ? 503 : 403);
        const result = await exchange.json() as { token?: unknown; accountId?: unknown };
        if (typeof result.token !== "string" || !/^a\.[A-Za-z0-9_-]{43}$/.test(result.token) ||
          typeof result.accountId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.accountId))
          return reject(503);
        const previous = localCookies.decode(req.headers.cookie);
        const session = previous?.accountId === result.accountId
          ? { ...previous, token: result.token, touched: Date.now() }
          : { token: result.token, accountId: result.accountId, csrf: randomBytes(32).toString("hex"), touched: Date.now() };
        res.setHeader("set-cookie", [localCookies.header(session), localCookies.clearLegacyHeader()]);
        res.writeHead(200, { "content-type": "application/json" }).end("{}");
        return true;
      }
      const response = await request(`${api.origin}${req.url}`, {
        method: req.method, redirect: "error", signal: AbortSignal.timeout(15_000),
        headers: { ...(cookie ? { cookie } : {}), ...(req.method === "POST" ?
          { origin: browserOrigin, "content-type": req.headers["content-type"] ?? "" } : {}) },
        ...(req.method === "POST" ? { body: Buffer.concat(chunks).toString("utf8") } : {}),
      });
      const body = await response.text();
      for (const value of response.headers.getSetCookie()) res.appendHeader("set-cookie", value);
      const localAccount = localCookies.decode(req.headers.cookie)?.accountId;
      let identityChanged = false;
      if (localAccount && response.ok && (req.url === "/account/sign-in" || req.url === "/account/session")) {
        try {
          const value = JSON.parse(body) as { subject?: { kind?: unknown; accountId?: unknown } | null };
          identityChanged = value.subject?.kind !== "account" || value.subject.accountId !== localAccount;
        } catch { identityChanged = true; }
      }
      if (localAccount && (identityChanged || req.url === "/account/sign-out" || (response.ok &&
        (req.url === "/account/change-password" || req.url === "/account/complete-reset"))))
        res.appendHeader("set-cookie", [localCookies.clearHeader(), localCookies.clearLegacyHeader()]);
      const retry = response.headers.get("retry-after");
      if (retry) res.setHeader("retry-after", retry);
      res.writeHead(response.status, { "content-type": "application/json", "x-content-type-options": "nosniff" })
        .end(body);
      return true;
    } catch { return reject(503); }
  };
}
