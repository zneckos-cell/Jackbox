import assert from "node:assert/strict";
import { test } from "node:test";
import { PlayerId, type Prompt } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { chooserForRound, createChooserOrder, selectPromptChoices } from "../src/prompts.ts";

const settings = roomFixture().settings;
const catalog: Prompt[] = Array.from({ length: 5 }, (_, i) => ({
  id: `prompt-${i}`, sv: `Svenskt motiv ${i}`, en: `English prompt ${i}`, categories: ["easy"], adult: false,
}));
const firstPrompt = catalog[0];
assert.ok(firstPrompt);

test("selection is deterministic, localized and excludes used choices", () => {
  const first = selectPromptChoices(catalog, settings, ["prompt-0"], () => 0.25);
  const second = selectPromptChoices([...catalog].reverse(), settings, ["prompt-0"], () => 0.25);
  assert.deepEqual(first, second);
  assert.equal(first.kind, "choices");
  if (first.kind === "choices") {
    assert.equal(first.locale, "sv");
    assert.equal(new Set(first.options.map((p) => p.id)).size, 3);
    assert.ok(first.options.every((p) => p.id !== "prompt-0"));
  }
});

test("filtering protects children and reports exhaustion without repeating", () => {
  const adult = { ...firstPrompt, id: "adult-prompt", categories: ["adult", "easy"], adult: true };
  const duplicate = { ...firstPrompt, id: "duplicate" };
  assert.deepEqual(selectPromptChoices([firstPrompt, duplicate, adult], settings, [], () => 0), {
    kind: "exhausted", available: 1,
  });
  assert.deepEqual(selectPromptChoices(catalog, settings, catalog.map((p) => p.id), () => 0), {
    kind: "exhausted", available: 0,
  });
  const adultSettings = { ...settings, childFriendly: false, categories: ["adult"] };
  assert.deepEqual(selectPromptChoices([adult], adultSettings, [], () => 0), { kind: "exhausted", available: 1 });
  assert.deepEqual(selectPromptChoices([adult], { ...adultSettings, categories: ["easy"] }, [], () => 0), {
    kind: "exhausted", available: 0,
  });
});

test("invalid catalog and randomness are rejected", () => {
  assert.throws(() => selectPromptChoices([...catalog, firstPrompt], settings, [], () => 0), /duplicatePromptId/);
  assert.throws(() => selectPromptChoices(catalog, settings, [], () => 1), /invalidRandom/);
});

test("frozen chooser order rotates evenly across rounds", () => {
  const players = [1, 2, 3].map((n) => PlayerId.parse(`00000000-0000-4000-8000-00000000000${n}`));
  const order = createChooserOrder(players, () => 0);
  assert.deepEqual(order, createChooserOrder([...players].reverse(), () => 0));
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((r) => chooserForRound(order, r)), [...order, ...order]);
  const first = players[0];
  assert.ok(first);
  assert.throws(() => createChooserOrder([first, first], () => 0));
  assert.throws(() => chooserForRound(order, -1));
});
