import assert from "node:assert/strict";
import { test } from "node:test";
import { roomFixture } from "@jackbox/types/testing";
import { drawingMessages, drawingTools, guestMessages, studioMessages } from "../../../modules/localization/index.ts";
import { joinPreview } from "../src/guest.ts";
import { startPreview } from "../src/preview.ts";

test("L01 guest dictionaries match and contain no empty messages", () => {
  assert.deepEqual(Object.keys(guestMessages.en).sort(), Object.keys(guestMessages.sv).sort());
  for (const entries of Object.values(guestMessages))
    assert.ok(Object.values(entries).every((message) => message.trim().length));
});

test("L01 studio dictionaries match and contain no empty messages", () => {
  assert.deepEqual(Object.keys(studioMessages.en).sort(), Object.keys(studioMessages.sv).sort());
  for (const entries of Object.values(studioMessages))
    assert.ok(Object.values(entries).every((message) => message.trim().length));
});
test("L01 D01 both drawing pages provide a localized label for every tool", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  assert.deepEqual(Object.keys(drawingMessages.en).sort(), Object.keys(drawingMessages.sv).sort());
  assert.equal(new Set(drawingTools).size, drawingTools.length);
  for (const locale of ["sv", "en"] as const) {
    const labels = drawingMessages[locale];
    assert.ok(Object.values(labels).every((message) => message.trim().length));
    const page = await fetch(new URL(`/draw/${locale}`, url));
    assert.equal(page.status, 200);
    const markup = await page.text();
    for (const key of drawingTools) assert.ok(markup.includes(`value="${key}">${labels[key]}</option>`));
    assert.ok(markup.includes(`aria-label="${labels.viewControls}"`));
    assert.ok(markup.includes(`aria-label="${labels.zoom}"`));
    assert.ok(markup.includes(`aria-label="${labels.panLeft}"`));
    assert.ok(markup.includes(`<legend id="layersLegend">${labels.layers}</legend>`));
    assert.ok(markup.includes(`>${labels.addLayer}</button>`));
    assert.ok(markup.includes(labels.layerLimit));
  }
  for (const path of ["/engine/tools/unknown.js", "/types/platform.js", "/engine/package.json"])
    assert.equal((await fetch(new URL(path, url))).status, 404);
});

test("R01 guest preview joins with normalized code and display name", () => {
  const original = roomFixture();
  const result = joinPreview(original.code.toLowerCase(), "  Åsa ");
  assert.ok(result.room);
  const me = result.room.players.find((p) => p.playerId === result.playerId);
  assert.equal(me?.nickname, "Åsa");
  assert.equal(me?.isHost, false);
  assert.equal(me?.startConfirmed, false);
  assert.equal(result.room.players.length, original.players.length + 1);
  assert.deepEqual(result.room.settings, original.settings);
  assert.deepEqual(roomFixture(), original);
});
test("SEC02 rejects unknown rooms, invalid, empty and duplicate names", () => {
  const { code } = roomFixture();
  assert.equal(joinPreview("TTTTTT", "Robin").error, "invalidCode");
  for (const name of ["", "   ", "<strong>", "x".repeat(33)])
    assert.equal(joinPreview(code, name).error, "invalidName");
  for (const name of ["Ｒobin", "  SAm ", "Alex"]) assert.equal(joinPreview(code, name).error, "taken");
});
test("L01 SEC02 preview responds with safe localized markup", async (t) => {
  const { server, url } = await startPreview();
  t.after(() => {
    server.close();
  });
  const send = (name: string) =>
    fetch(url, {
      method: "POST",
      body: new URLSearchParams({ code: roomFixture().code, name, lang: "en", action: "join" }),
    });
  const error = await (await send('"><img src=x>')).text();
  assert.match(error, /lang="en"/);
  assert.ok(!error.includes("<img"));
  assert.ok(error.includes(guestMessages.en.invalidName));
  const lobby = await (await send("Pia & Max")).text();
  assert.ok(lobby.includes("Pia &amp; Max"));
  assert.equal((await fetch(new URL("private", url))).status, 404);
  assert.equal((await send("a".repeat(4200))).status, 413);
});
