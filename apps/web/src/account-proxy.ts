import type { IncomingMessage, ServerResponse } from "node:http";

// Local, opt-in proxy. Only account routes and account cookies may reach the API.
export function createAccountProxy(browserOrigin: string, apiOrigin: string, request: typeof fetch = fetch) {
  const browser = new URL(browserOrigin);
  const api = new URL(apiOrigin);
  const local = (url: URL) => ["http:", "https:"].includes(url.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.username && !url.password;
  if (!local(browser) || browser.origin !== browserOrigin || !local(api) || api.origin !== apiOrigin)
    throw Error("localAccountProxyRequired");
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (!/^\/account\/(sign-in|sign-up|reset|verify|complete-reset|sign-out|change-password|email-change|complete-email-change|session|profile)$/.test(req.url ?? "")) return false;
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
      const response = await request(`${api.origin}${req.url}`, {
        method: req.method, redirect: "error", signal: AbortSignal.timeout(15_000),
        headers: { ...(cookie ? { cookie } : {}), ...(req.method === "POST" ?
          { origin: browserOrigin, "content-type": req.headers["content-type"] ?? "" } : {}) },
        ...(req.method === "POST" ? { body: Buffer.concat(chunks).toString("utf8") } : {}),
      });
      for (const value of response.headers.getSetCookie()) res.appendHeader("set-cookie", value);
      const retry = response.headers.get("retry-after");
      if (retry) res.setHeader("retry-after", retry);
      res.writeHead(response.status, { "content-type": "application/json", "x-content-type-options": "nosniff" })
        .end(await response.text());
      return true;
    } catch { return reject(503); }
  };
}
