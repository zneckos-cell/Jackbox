import type { IncomingMessage, ServerResponse } from "node:http";
import { type AccountId, PrivateProfile } from "@jackbox/types";
import { z } from "zod";
import type { createAccountService } from "./account-service.ts";

type AccountService = ReturnType<typeof createAccountService>;
const sessionCookie = "jb-account";
const verificationCookie = "jb-verification";
const resetCookie = "jb-reset";
const email = z.email().max(254);
const password = z.string().min(1).max(1024);
const code = z.string().min(1).max(2048);
const changes = PrivateProfile.omit({ accountId: true });
const isSessionBusy = (error: unknown) => error instanceof Error && error.message === "sessionBusy";
const schemas = {
  "sign-in": z.strictObject({ email, password, remember: z.boolean() }),
  "sign-up": z.strictObject({ email, password }),
  reset: z.strictObject({ email }),
  verify: z.strictObject({ code }),
  "complete-reset": z.strictObject({ code, password }),
  "sign-out": z.strictObject({ scope: z.enum(["local", "all"]) }),
  "change-password": z.strictObject({ currentPassword: password, newPassword: password }),
  "email-change": z.strictObject({ email, currentPassword: password }),
  "complete-email-change": z.strictObject({ code }),
  profile: z.strictObject({ changes }),
  "game-token": z.strictObject({}),
};

function cookieValue(req: IncomingMessage, name: string) {
  const values = (req.headers.cookie ?? "").split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  if (values.length !== 1) return null;
  const value = values[0]?.slice(name.length + 1);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
async function jsonBody(req: IncomingMessage) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) throw new SyntaxError();
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += bytes.length;
    if (length > 8192) throw new RangeError();
    chunks.push(bytes);
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) as unknown;
}

export function createAccountHttp(service: AccountService, browserOrigin: string,
  options: { now?: () => number; issueGameToken?: (ref: string, accountId: AccountId) => string } = {}) {
  const origin = new URL(browserOrigin);
  if (origin.origin !== browserOrigin || !["http:", "https:"].includes(origin.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) throw Error("invalidBrowserOrigin");
  const secure = origin.protocol === "https:" ? "; Secure" : "";
  const now = options.now ?? Date.now;
  const attempts = new Map<string, { count: number; until: number }>();
  function limited(kind: string, address: string) {
    const time = now();
    for (const [key, value] of attempts) if (value.until <= time) attempts.delete(key);
    const key = `${kind}:${address}`;
    const current = attempts.get(key);
    if (!current) {
      if (attempts.size >= 4096) return true;
      attempts.set(key, { count: 1, until: time + 60_000 });
      return false;
    }
    if (current.count >= (kind === "login" ? 10 : 5)) return true;
    current.count++;
    return false;
  }
  return async function accountHttp(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const match = /^\/account\/(sign-in|sign-up|reset|verify|complete-reset|sign-out|change-password|email-change|complete-email-change|session|profile|game-token)$/.exec(req.url ?? "");
    if (!match) return false;
    const route = match[1] as keyof typeof schemas | "session";
    const cookies: string[] = [];
    const setCookie = (name: string, value: string, age?: number) => {
      cookies.push(`${name}=${value}; Path=/account; HttpOnly; SameSite=Lax${secure}${age === undefined ? "" : `; Max-Age=${age}`}`);
      res.setHeader("set-cookie", cookies);
    };
    const clear = (name: string) => setCookie(name, "", 0);
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store",
        "x-content-type-options": "nosniff" });
      res.end(JSON.stringify(body));
      return true;
    };
    if (req.method === "GET" && (route === "session" || route === "profile")) {
      if (req.headers.origin && req.headers.origin !== browserOrigin) return reply(403, { error: "unavailable" });
      const ref = cookieValue(req, sessionCookie);
      if (route === "session") {
        try { return reply(200, { subject: ref ? await service.resume(ref) : null }); }
        catch (error) {
          if (isSessionBusy(error)) return reply(503, { error: "unavailable" });
          clear(sessionCookie);
          return reply(200, { subject: null });
        }
      }
      if (!ref) return reply(401, { error: "unavailable" });
      try { return reply(200, { profile: await service.profiles(ref).getMine() }); }
      catch { return reply(401, { error: "unavailable" }); }
    }
    if (req.method !== "POST" || route === "session") return reply(405, { error: "unavailable" });
    if (req.headers.origin !== browserOrigin) return reply(403, { error: "unavailable" });
    if ((route === "sign-in" || route === "sign-up" || route === "reset" || route === "change-password" || route === "email-change") &&
      limited(route === "sign-in" ? "login" : route === "change-password" || route === "email-change" ? "password" : "email",
        req.socket.remoteAddress ?? "unknown")) {
      res.setHeader("retry-after", "60");
      return reply(429, { error: "unavailable" });
    }
    const ref = cookieValue(req, route === "verify" ? verificationCookie :
      route === "complete-reset" ? resetCookie : sessionCookie);
    if (route === "verify") clear(verificationCookie);
    if (route === "complete-reset") clear(resetCookie);
    if (route === "sign-out") clear(sessionCookie);
    try {
      const raw = await jsonBody(req);
      switch (route) {
        case "game-token": {
          schemas[route].parse(raw);
          if (!ref || !options.issueGameToken) throw Error();
          const subject = await service.resume(ref);
          const token = options.issueGameToken(ref, subject.accountId);
          return reply(200, { token, accountId: subject.accountId });
        }
        case "sign-in": {
          const input = schemas[route].parse(raw);
          const session = await service.signIn(input.email, input.password, input.remember);
          const subject = await service.resume(session);
          if (ref && ref !== session) service.revokeLocalSession(ref);
          setCookie(sessionCookie, session, input.remember ? 30 * 24 * 60 * 60 : undefined);
          return reply(200, { subject });
        }
        case "sign-up": {
          const input = schemas[route].parse(raw);
          setCookie(verificationCookie, await service.startVerification(input.email, input.password), 900);
          return reply(200, {});
        }
        case "reset": {
          const input = schemas[route].parse(raw);
          setCookie(resetCookie, await service.startReset(input.email), 900);
          return reply(200, {});
        }
        case "verify": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          await service.completeVerification(ref, input.code);
          return reply(200, {});
        }
        case "complete-reset": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          await service.completePasswordReset(ref, input.code, input.password);
          return reply(200, {});
        }
        case "sign-out": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          try { await service.signOut(ref, input.scope); }
          finally { service.revokeLocalSession(ref, input.scope); }
          return reply(200, {});
        }
        case "change-password": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          await service.changePassword(ref, input.currentPassword, input.newPassword);
          clear(sessionCookie);
          return reply(200, {});
        }
        case "email-change": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          await service.requestEmailChange(ref, input.email, input.currentPassword);
          return reply(200, {});
        }
        case "complete-email-change": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          await service.completeEmailChange(ref, input.code);
          return reply(200, {});
        }
        case "profile": {
          const input = schemas[route].parse(raw);
          if (!ref) throw Error();
          return reply(200, { profile: await service.profiles(ref).updateMine(input.changes) });
        }
      }
    } catch (error) {
      if (isSessionBusy(error)) return reply(503, { error: "unavailable" });
      return reply(error instanceof RangeError ? 413 : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 401,
        { error: "unavailable" });
    }
  };
}
