import { randomUUID } from "node:crypto";
import { CommandEnvelope, CommandResult, GameView, RoomSnapshot, type Settings } from "@jackbox/types";

export function defaultSettings(locale: "sv" | "en"): Settings {
  return { gameKey: "draw-and-vote", locale, promptLocale: locale, durationMs: 180000,
    roundsPolicy: "rotation", categories: ["easy", "kids"], childFriendly: true,
    customPromptEnabled: true, earlyFinish: true, spectatorsEnabled: true, spectatorsCanVote: true,
    spectatorLiveEnabled: true, allowRoleChange: true, anonymous: true, reactionTypes: ["heart", "art"] };
}

export class InvalidSessionError extends Error {
  constructor() { super("denied"); }
}

// The bearer stays on the web server. The browser receives a separate session cookie.
export class LocalGameGateway {
  private readonly base: string;
  private readonly fetcher: typeof fetch;
  constructor(base: string, fetcher: typeof fetch = fetch) {
    const url = new URL(base);
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
      throw new Error("localServerRequired");
    this.base = url.origin;
    this.fetcher = fetcher;
  }
  private async request(path: string, token?: string, value?: unknown, missingIsDenied = false) {
    const response = await this.fetcher(`${this.base}${path}`, {
      method: value === undefined ? "GET" : "POST",
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(value === undefined ? {} : { "content-type": "application/json" }) },
      ...(value === undefined ? {} : { body: JSON.stringify(value) }),
      redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401) throw new InvalidSessionError();
    if (!response.ok) throw new Error(response.status === 403 ||
      (missingIsDenied && response.status === 404) ? "denied" : "conflict");
    return response.json() as Promise<unknown>;
  }
  async guest() {
    const result = await this.request("/guest", undefined, {});
    if (!result || typeof result !== "object" || !("token" in result) || typeof result.token !== "string")
      throw new Error("invalid");
    return result.token;
  }
  async enter(token: string, input: Extract<CommandEnvelope, { kind: "createRoom" | "join" }>) {
    const command = CommandEnvelope.parse(input);
    const result = await this.request("/commands", token, command);
    if (!result || typeof result !== "object" || !("room" in result) || !("playerId" in result) ||
      typeof result.playerId !== "string") throw new Error("invalid");
    return { room: RoomSnapshot.parse(result.room), playerId: result.playerId };
  }
  async send(token: string, input: Exclude<CommandEnvelope, { kind: "createRoom" | "join" }>) {
    return CommandResult.parse(await this.request("/commands", token, CommandEnvelope.parse(input)));
  }
  async room(token: string, id: string) {
    const safeId = RoomSnapshot.shape.roomId.parse(id);
    return RoomSnapshot.parse(await this.request(`/rooms/${safeId}`, token));
  }
  async session(token: string, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("invalid");
    return GameView.parse(await this.request(`/sessions/${id}`, token));
  }
  async drawing(token: string, drawingId: string, sessionId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(drawingId) || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error("invalid");
    return this.request(`/drawings/${drawingId}?sessionId=${sessionId}`, token);
  }
  async writeDrawing(token: string, drawingId: string, request: unknown) {
    if (!/^[0-9a-f-]{36}$/i.test(drawingId)) throw new Error("invalid");
    return this.request(`/drawings/${drawingId}`, token, request);
  }
  async liveList(token: string, sessionId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error("invalid");
    const result = await this.request(`/live/${sessionId}`, token);
    if (!Array.isArray(result)) throw new Error("invalid");
    return result.map((entry: unknown) => {
      if (!entry || typeof entry !== "object" || !("drawingId" in entry) || !("playerId" in entry) ||
        !("nickname" in entry) || typeof entry.drawingId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(entry.drawingId) || typeof entry.playerId !== "string" ||
        typeof entry.nickname !== "string") throw new Error("invalid");
      return { drawingId: entry.drawingId, playerId: entry.playerId, nickname: entry.nickname };
    });
  }
  async liveRead(token: string, sessionId: string, drawingId: string) {
    if (![sessionId, drawingId].every((id) => /^[0-9a-f-]{36}$/i.test(id))) throw new Error("invalid");
    return this.request(`/live/${sessionId}/${drawingId}`, token, undefined, true);
  }
  async livePublish(token: string, sessionId: string, drawingId: string, value: unknown) {
    if (![sessionId, drawingId].every((id) => /^[0-9a-f-]{36}$/i.test(id))) throw new Error("invalid");
    return this.request(`/live/${sessionId}/${drawingId}`, token, value);
  }
  async image(token: string, imageId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(imageId)) throw new Error("invalid");
    const response = await this.fetcher(`${this.base}/images/${imageId}`, {
      headers: { authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok || response.headers.get("content-type") !== "image/png") throw new Error("denied");
    return new Uint8Array(await response.arrayBuffer());
  }
  async galleryZip(token: string, sessionId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error("invalid");
    const response = await this.fetcher(`${this.base}/sessions/${sessionId}/gallery.zip`, {
      headers: { authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok || response.headers.get("content-type") !== "application/zip") throw new Error("denied");
    const length = Number(response.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length < 1 || length > 64 * 1024 * 1024) throw new Error("tooLarge");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== length) throw new Error("invalid");
    return bytes;
  }
  command(input: unknown) {
    if (!input || typeof input !== "object") throw new Error("invalid");
    return CommandEnvelope.parse({ ...input, commandId: randomUUID(), schemaVersion: 1 });
  }
}
