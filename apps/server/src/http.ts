import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { MAX_COMMAND_BYTES, MAX_OPERATION_BYTES, parseCommand, type CommandEnvelope } from "@jackbox/types";
import { ZodError } from "zod";
import { ServerConflict, ServerDenied } from "./repository.ts";
import { EntryRateLimiter } from "./entry-rate-limit.ts";

export type CommandHandler = (subject: string, command: CommandEnvelope) => Promise<unknown>;
export type ViewHandler = (subject: string, kind: "room" | "session", id: string) => Promise<unknown>;
export type DrawingHandlers = {
  write: (subject: string, drawingId: string, body: unknown) => Promise<unknown>;
  read?: (subject: string, drawingId: string, sessionId: string) => Promise<unknown>;
  image: (subject: string, imageId: string) => Promise<Uint8Array>;
  galleryZip?: (subject: string, sessionId: string) => Promise<Uint8Array>;
  live?: {
    list: (subject: string, sessionId: string) => Promise<unknown>;
    read: (subject: string, sessionId: string, drawingId: string) => Promise<unknown>;
    publish: (subject: string, sessionId: string, drawingId: string, body: unknown) => Promise<unknown>;
  };
};
function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store",
    "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(body));
}
async function body(req: IncomingMessage, limit = MAX_COMMAND_BYTES) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw new RangeError("tooLarge");
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}
export function createApi(identity: { issue(): string; verify(token: string): string | null }, handle?: CommandHandler, view?: ViewHandler, drawings?: DrawingHandlers,
  entryLimits = new EntryRateLimiter(), accounts?: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>,
  guard?: (req: IncomingMessage, res: ServerResponse, work: () => Promise<void>) => Promise<void>) {
  const serve = async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (accounts && await accounts(req, res)) return;
      const limited = (kind: "guest" | "join") => {
        const retry = entryLimits.check(kind, req.socket.remoteAddress);
        if (retry === null) return false;
        res.setHeader("retry-after", String(retry));
        json(res, 429, { error: "unavailable" });
        return true;
      };
      if (req.method === "GET" && req.url === "/health") return json(res, 200, { ok: true });
      // Browser requests from other origins are rejected. Local development uses a same-origin proxy.
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        return json(res, 403, { error: "denied" });
      if (req.method === "POST" && req.url === "/guest") {
        if (limited("guest")) return;
        return json(res, 200, { token: identity.issue() });
      }
      const galleryZip = req.method === "GET" ? /^\/sessions\/([a-zA-Z0-9-]{1,64})\/gallery\.zip$/.exec(req.url ?? "") : null;
      if (galleryZip) {
        const auth = req.headers.authorization;
        const subject = auth?.startsWith("Bearer ") ? identity.verify(auth.slice(7)) : null;
        if (!subject) return json(res, 401, { error: "denied" });
        if (!drawings?.galleryZip) return json(res, 503, { error: "unavailable" });
        const zip = await drawings.galleryZip(subject, galleryZip[1] ?? "");
        res.writeHead(200, { "content-type": "application/zip", "content-disposition": 'attachment; filename="jackbox-gallery.zip"',
          "content-length": zip.byteLength, "cache-control": "no-store", "x-content-type-options": "nosniff" });
        res.end(zip);
        return;
      }
      const live = /^\/live\/([a-zA-Z0-9-]{1,64})(?:\/([a-zA-Z0-9-]{1,64}))?$/.exec(req.url ?? "");
      if (live && ["GET", "POST"].includes(req.method ?? "")) {
        const auth = req.headers.authorization;
        const subject = auth?.startsWith("Bearer ") ? identity.verify(auth.slice(7)) : null;
        if (!subject) return json(res, 401, { error: "denied" });
        if (!drawings?.live) return json(res, 503, { error: "unavailable" });
        const session = live[1] ?? "";
        const drawing = live[2];
        if (req.method === "GET") return json(res, 200, drawing
          ? await drawings.live.read(subject, session, drawing) : await drawings.live.list(subject, session));
        if (!drawing) return json(res, 404, { error: "invalid" });
        const bytes = await body(req, MAX_OPERATION_BYTES);
        let input: unknown;
        try { input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
        catch { return json(res, 400, { error: "invalid" }); }
        return json(res, 200, await drawings.live.publish(subject, session, drawing, input));
      }
      const drawingRead = req.method === "GET" ? /^\/drawings\/([a-zA-Z0-9-]{1,64})\?sessionId=([a-zA-Z0-9-]{1,64})$/.exec(req.url ?? "") : null;
      if (drawingRead) {
        const auth = req.headers.authorization;
        const subject = auth?.startsWith("Bearer ") ? identity.verify(auth.slice(7)) : null;
        if (!subject) return json(res, 401, { error: "denied" });
        if (!drawings?.read) return json(res, 503, { error: "unavailable" });
        return json(res, 200, await drawings.read(subject, drawingRead[1] ?? "", drawingRead[2] ?? ""));
      }
      const drawing = /^\/(drawings|images)\/([a-zA-Z0-9-]{1,64})$/.exec(req.url ?? "");
      if (drawing && ((drawing[1] === "drawings" && req.method === "POST") ||
        (drawing[1] === "images" && req.method === "GET"))) {
        const auth = req.headers.authorization;
        const subject = auth?.startsWith("Bearer ") ? identity.verify(auth.slice(7)) : null;
        if (!subject) return json(res, 401, { error: "denied" });
        if (!drawings) return json(res, 503, { error: "unavailable" });
        if (drawing[1] === "images") {
          const image = await drawings.image(subject, drawing[2] ?? "");
          res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store",
            "x-content-type-options": "nosniff" });
          res.end(image);
          return;
        }
        const bytes = await body(req, MAX_OPERATION_BYTES * 16 + 4096);
        let input: unknown;
        try { input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
        catch { return json(res, 400, { error: "invalid" }); }
        return json(res, 200, await drawings.write(subject, drawing[2] ?? "", input));
      }
      const match = req.method === "GET" ? /^\/(rooms|sessions)\/([a-zA-Z0-9-]{1,64})$/.exec(req.url ?? "") : null;
      if (match) {
        const auth = req.headers.authorization;
        const subject = auth?.startsWith("Bearer ") ? identity.verify(auth.slice(7)) : null;
        if (!subject) return json(res, 401, { error: "denied" });
        if (!view) return json(res, 503, { error: "unavailable" });
        return json(res, 200, await view(subject, match[1] === "rooms" ? "room" : "session", match[2] ?? ""));
      }
      if (req.method !== "POST" || req.url !== "/commands") return json(res, 404, { error: "invalid" });
      const auth = req.headers.authorization;
      const subject = auth?.startsWith("Bearer ") ? identity.verify(auth.slice(7)) : null;
      if (!subject) return json(res, 401, { error: "denied" });
      if (!handle) return json(res, 503, { error: "unavailable" });
      const command = parseCommand(await body(req));
      if (command.kind === "join" && limited("join")) return;
      return json(res, 200, await handle(subject, command));
    } catch (error) {
      if (error instanceof ServerDenied) return json(res, 403, { error: "denied" });
      if (error instanceof ServerConflict) return json(res, 409, { error: "conflict" });
      if (error instanceof RangeError) return json(res, 413, { error: "invalid" });
      if (error instanceof ZodError || error instanceof SyntaxError) return json(res, 400, { error: "invalid" });
      return json(res, 500, { error: "unavailable" });
    }
  };
  return createServer((req, res) => {
    const work = async () => { await serve(req, res); };
    void (guard ? guard(req, res, work) : work()).catch(() => {
      if (!res.headersSent) json(res, 503, { error: "unavailable" });
    });
  });
}
