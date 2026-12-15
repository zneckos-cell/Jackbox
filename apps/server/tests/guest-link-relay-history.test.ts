import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { RelayState } from "@jackbox/drawing-relay/plugin";
import { AccountId, defaultGalleryQuery, FrozenDrawingRef, SessionId, Settings } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import type { Pool } from "pg";
import type { createAccountService } from "../src/account-service.ts";
import { createGuestLinks } from "../src/guest-links.ts";
import { GameIdentity, GuestIdentity } from "../src/identity.ts";
import { pack, projectGame, startGame } from "../src/platform/game.ts";
import { SessionRepository } from "../src/repository.ts";

test("relay history includes metadata even when the saved gallery filter hides the drawing", async () => {
  const db = new PGlite();
  const query = async (sql: string, args?: unknown[]) => {
    if (sql.includes("CREATE TABLE")) { await db.exec(sql); return { rows: [] }; }
    return db.query(sql, args);
  };
  const client = { query, release() {} };
  const pool = { query, connect: async () => client } as unknown as Pool;
  const account = AccountId.parse(randomUUID());
  const service = { sessionOwner: () => account } as unknown as ReturnType<typeof createAccountService>;
  const identity = new GameIdentity(new GuestIdentity("a".repeat(32)), () => false);
  const links = createGuestLinks(pool, identity);
  const server = createServer((req, res) => {
    void links.handle(req, res, service, "http://127.0.0.1").then((handled) => {
      if (!handled) res.writeHead(404).end();
    });
  });
  try {
    const sessions = new SessionRepository(pool);
    await sessions.migrate();
    const room = roomFixture();
    room.settings = Settings.parse({ ...room.settings, gameKey: "drawing-relay",
      relaySettings: { mode: "parallel", describeMs: 30000, lockPrevious: true, finalVote: true } });
    const lobby = { room, locked: false, members: room.players.map((p) => ({
      subject: p.playerId, playerId: p.playerId,
    })) };
    const sessionId = SessionId.parse(randomUUID());
    const data = startGame(lobby, sessionId, 1000);
    const relay = data.game as RelayState;
    const assignment = relay.plan[0]?.[0];
    assert.ok(assignment);
    const other = room.players.find((p) => p.playerId !== assignment.drawerId && p.role === "active");
    assert.ok(other);
    const frozen = FrozenDrawingRef.parse({ drawingId: randomUUID(), revision: 0,
      finalImageRef: randomUUID(), status: "frozen" });
    relay.entries = [{ chainId: assignment.chainId, step: assignment.step, instruction: "A purple kite", frozen }];
    relay.phase.phaseKey = "gallery";
    relay.galleryQuery = { ...defaultGalleryQuery, filters: { creatorId: other.playerId } };
    const subject = assignment.drawerId;
    const filtered = projectGame(data, subject, 1000).phase;
    assert.equal(filtered.phaseKey, "gallery");
    if (filtered.phaseKey !== "gallery") throw Error("missingGallery");
    assert.equal(filtered.presentation?.entries.length, 0);
    await sessions.create(pack(data));
    await query("INSERT INTO jb_account_history(account_id,session_id,player_id) VALUES($1,$2,$3)",
      [account, sessionId, assignment.drawerId]);
    await query(`INSERT INTO jb_drawings(session_id,drawing_id,owner_id,phase_revision,revision,journal,frozen_ref,png)
      VALUES($1,$2,$3,0,0,$4,$5,$6)`, [sessionId, frozen.drawingId, assignment.drawerId,
      Buffer.from([1]), JSON.stringify(frozen), Buffer.from([1])]);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(`http://127.0.0.1:${address.port}/account/history/${sessionId}`,
      { headers: { cookie: `jb-account=${"a".repeat(43)}` } });
    assert.equal(response.status, 200);
    const body = await response.json() as { drawings: unknown[] };
    assert.deepEqual(body.drawings, [{ drawingId: frozen.drawingId, prompt: "A purple kite", score: null }]);
  } finally {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.close();
  }
});
