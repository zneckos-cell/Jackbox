import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { accountMessages } from "../../../modules/localization/index.ts";
import { createAccountProxy } from "./account-proxy.ts";
import type { LocalSessionCookie } from "./local-session-cookie.ts";

export function configuredAccounts(cookies?: LocalSessionCookie) {
  const origin = process.env.JACKBOX_ACCOUNT_ORIGIN;
  if (!origin) return null;
  const proxy = createAccountProxy(origin, process.env.JACKBOX_API_URL ?? "http://127.0.0.1:3001", fetch, cookies);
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
      "content-security-policy": `default-src 'none'; script-src 'self' 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'`,
    }).end(`<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1"><title>${accountMessages[locale].title}</title>
      <style nonce="${nonce}">
      :root{color-scheme:dark;--bg:#070910;--panel:#101525;--text:#e8f4ff;--accent:#00e5ff;--muted:#b6c6dc}
      *{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 90% 0,#103447,transparent 38rem),var(--bg);color:var(--text);font:1rem/1.55 system-ui}
      main{width:min(100% - 2rem,46rem);margin:clamp(1rem,5vw,4rem) auto}
      section,main>form{background:linear-gradient(135deg,#19243a,var(--panel));border:1px solid #354660;border-radius:1rem;padding:clamp(1rem,4vw,2rem);margin:1rem 0}
      h1,h2{line-height:1.2;margin:0 0 .8rem}p{color:var(--muted)}
      label{display:block;margin:.8rem 0}input:not([type=checkbox]),select{display:block;width:100%;margin-top:.3rem}
      button,input,select{font:inherit;padding:.65rem;border:1px solid #65718a;border-radius:.5rem}
      button{min-height:44px;background:var(--panel);color:var(--text);cursor:pointer;margin:.25rem .25rem .25rem 0}
      button[type=submit]{background:var(--accent);color:#07131b;border-color:transparent;font-weight:650}
      a{color:var(--accent);display:inline-flex;align-items:center;min-height:44px;margin-right:1rem}
      :focus-visible{outline:3px solid var(--accent);outline-offset:3px}[hidden]{display:none!important}
      </style>
      <script type="importmap" nonce="${nonce}">{"imports":{"@jackbox/types":"/types/index.js","zod":"/zod/index.js"}}</script>
      <script type="module" src="/account-page-client.js"></script></head><body><main></main></body></html>`);
    return true;
  };
}
