import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { accountMessages } from "../../../modules/localization/index.ts";
import { createAccountProxy } from "./account-proxy.ts";

export function configuredAccounts() {
  const origin = process.env.JACKBOX_ACCOUNT_ORIGIN;
  if (!origin) return null;
  const proxy = createAccountProxy(origin, process.env.JACKBOX_API_URL ?? "http://127.0.0.1:3001");
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (await proxy(req, res)) return true;
    const route = /^\/accounts\/(sv|en)(?:\/(?:profile|security))?$/.exec(req.url ?? "");
    const callback = /^\/accounts\/callback(?:\?[^#]*)?$/.test(req.url ?? "");
    if (req.method !== "GET" || (!route && !callback)) return false;
    if (req.headers.host !== new URL(origin).host) { res.writeHead(403).end(); return true; }
    const locale = route?.[1] === "en" ? "en" : "sv";
    const nonce = randomBytes(18).toString("base64");
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
      "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
      "content-security-policy": `default-src 'none'; script-src 'self' 'nonce-${nonce}'; connect-src 'self'; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'`,
    }).end(`<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>${accountMessages[locale].title}</title>
      <style nonce="${nonce}">body{font:1rem system-ui;max-width:38rem;margin:2rem auto;padding:1rem}label,a{display:block;margin:.7rem 0}button,input,select{font:inherit;padding:.5rem}</style>
      <script type="importmap" nonce="${nonce}">{"imports":{"@jackbox/types":"/types/index.js","zod":"/zod/index.js"}}</script>
      <script type="module" src="/account-page-client.js"></script></head><body><main></main></body></html>`);
    return true;
  };
}
