import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { selectPromptChoices } from "@jackbox/draw-and-vote/prompts";
import { Prompt } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";

async function loadCatalog() {
  const raw: unknown = JSON.parse(await readFile(new URL("../../../catalog.json", import.meta.url), "utf8"));
  assert.ok(Array.isArray(raw));
  return raw.map((entry) => Prompt.parse(entry));
}

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test("child mode and adult opt-in keep catalog choices separated in both languages", async () => {
  const catalog = await loadCatalog();
  const settings = roomFixture().settings;
  const scenarios = [
    { childFriendly: true, categories: ["easy", "kids", "fantasy"] },
    { childFriendly: false, categories: ["easy", "fantasy"] },
    { childFriendly: false, categories: ["adult"] },
    { childFriendly: false, categories: ["adult", "easy", "fantasy"] },
  ];
  for (const promptLocale of ["sv", "en"] as const) {
    for (const scenario of scenarios) {
      for (let seed = 0; seed < 8; seed++) {
        const choices = selectPromptChoices(catalog, { ...settings, ...scenario, promptLocale }, [], seededRandom(seed));
        assert.ok(choices.kind === "choices");
        assert.equal(new Set(choices.options.map((p) => p.id)).size, 3);
        assert.equal(new Set(choices.options.map((p) => p[promptLocale].normalize("NFC").toLocaleLowerCase(promptLocale))).size, 3);
        for (const prompt of choices.options) {
          assert.ok(prompt.categories.some((category) => scenario.categories.includes(category)));
          if (scenario.childFriendly || !scenario.categories.includes("adult")) assert.equal(prompt.adult, false);
          if (scenario.categories.length === 1 && scenario.categories[0] === "adult") assert.equal(prompt.adult, true);
        }
      }
    }
  }
});

test("used catalog entries are excluded and insufficient choices report exhaustion", async () => {
  const catalog = await loadCatalog();
  const settings = { ...roomFixture().settings, childFriendly: true, categories: ["kids"] };
  const candidates = catalog.filter((p) => !p.adult && p.categories.includes("kids"));
  const remaining = candidates.slice(0, 3);
  const used = catalog.filter((p) => !remaining.some((r) => r.id === p.id)).map((p) => p.id);
  for (const promptLocale of ["sv", "en"] as const) {
    const result = selectPromptChoices(catalog, { ...settings, promptLocale }, used, seededRandom(42));
    assert.ok(result.kind === "choices");
    assert.deepEqual(new Set(result.options.map((p) => p.id)), new Set(remaining.map((p) => p.id)));
    const exhausted = selectPromptChoices(catalog, { ...settings, promptLocale }, [...used, ...remaining.map((p) => p.id)], seededRandom(42));
    assert.deepEqual(exhausted, { kind: "exhausted", available: 0 });
  }
});
