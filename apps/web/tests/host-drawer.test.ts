import assert from "node:assert/strict";
import { test } from "node:test";
import { roomFixture } from "@jackbox/types/testing";
import { hostDrawer } from "../src/host-drawer.ts";
import { lobbyControls } from "../src/local-lobby-settings.ts";

test("only the host gets the drawer, including settings and player tools", () => {
  const room = roomFixture();
  const host = room.players.find((player) => player.isHost);
  assert.ok(host);
  for (const locale of ["sv", "en"] as const) {
    assert.equal(hostDrawer(lobbyControls(room, undefined, locale, "csrf"), locale), "");
    const controls = lobbyControls(room, host.playerId, locale, "csrf");
    const markup = hostDrawer(controls, locale);
    assert.ok(markup.includes(controls));
    assert.match(markup, /popovertarget="host-drawer"/);
    assert.match(markup, /popovertargetaction="hide"/);
    assert.match(markup, locale === "sv" ? /Stäng panelen/ : /Close panel/);
  }
});
