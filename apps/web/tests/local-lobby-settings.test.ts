import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { CommandEnvelope } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { lobbyControlCommand, lobbyControls } from "../src/local-lobby-settings.ts";

test("host can configure both games and manage roles with validated commands", () => {
  const room = roomFixture();
  const host = room.players.find((p) => p.isHost);
  assert.ok(host);
  assert.equal(lobbyControls(room, undefined, "sv", "csrf"), "");
  const html = lobbyControls(room, host.playerId, "sv", "csrf");
  assert.match(html, /drawing-relay/);
  assert.doesNotMatch(html, /name="finalVote"/);
  assert.match(html, /name="csrf"/);
  for (const category of ["easy", "absurd", "situations", "fantasy", "games", "kids", "adult"])
    assert.ok(html.includes(`name="categories" value="${category}"`));
  const fields = new URLSearchParams({ action: "settings", gameKey: "drawing-relay", durationMs: "180000",
    roundsPolicy: "rotation", promptLocale: "en", categories: "easy", childFriendly: "1",
    spectatorsEnabled: "1", mode: "parallel", describeMs: "30000", lockPrevious: "1", finalVote: "1" });
  const parse = (input: URLSearchParams) => CommandEnvelope.parse({ schemaVersion: 1, commandId: randomUUID(),
    ...lobbyControlCommand(input, room) as object });
  const command = parse(fields);
  assert.equal(command.kind, "setSettings");
  if (command.kind !== "setSettings") throw Error("unexpectedCommand");
  assert.equal(command.payload.settings.relaySettings?.finalVote, false);
  fields.append("categories", "kids");
  const withCategories = parse(fields);
  assert.equal(withCategories.kind, "setSettings");
  if (withCategories.kind !== "setSettings") throw Error("unexpectedCommand");
  assert.deepEqual(withCategories.payload.settings.categories, ["easy", "kids"]);
  fields.set("mode", "shared");
  assert.doesNotThrow(() => parse(fields));
  fields.set("mode", "blind");
  const blind = parse(fields);
  assert.equal(blind.kind, "setSettings");
  if (blind.kind !== "setSettings") throw Error("unexpectedCommand");
  assert.equal(blind.payload.settings.relaySettings?.mode, "blind");
  assert.match(html, /value="blind"/);
  assert.match(lobbyControls(room, host.playerId, "en", "csrf"), /Blind Drawing Relay/);
  const role = parse(new URLSearchParams({ action: "role", target: host.playerId, role: "spectator" }));
  assert.equal(role.kind, "setRole");
  assert.equal(parse(new URLSearchParams({ action: "lock" })).kind, "lockRoom");
});
