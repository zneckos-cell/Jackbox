import assert from "node:assert/strict";
import test from "node:test";
import { createGameSound, phaseCue } from "../src/game-sound.ts";

test("game phases map to distinct sound cues", () => {
  for (const phase of ["promptSelect", "describe", "draw"]) assert.equal(phaseCue(phase), "start");
  for (const phase of ["reveal", "relayReveal"]) assert.equal(phaseCue(phase), "reveal");
  assert.equal(phaseCue("awards"), "awards");
  assert.equal(phaseCue("finalResults"), "end");
  assert.equal(phaseCue("gallery"), null);
});

test("sound remains silent when disabled or audio is unavailable", async () => {
  const sound = createGameSound();
  assert.equal(sound.play("start"), false);
  assert.equal(await sound.activate(), false);
  sound.configure(true, 1);
  assert.equal(await sound.activate(), false);
  assert.equal(sound.play("warning"), false);
  sound.close();
});
