import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { LocalGameGateway } from "../src/local-game-gateway.ts";

test("live reads distinguish missing access from a temporary upstream failure", async () => {
  const sessionId = randomUUID();
  const drawingId = randomUUID();
  for (const [status, error] of [[401, "denied"], [403, "denied"], [404, "denied"], [503, "conflict"]] as const) {
    const fetcher: typeof fetch = async () => new Response(null, { status });
    const gateway = new LocalGameGateway("http://127.0.0.1:3001", fetcher);
    await assert.rejects(gateway.liveRead("token", sessionId, drawingId), new RegExp(error));
  }
});
