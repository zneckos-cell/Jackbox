import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { selectPromptChoices } from "@jackbox/draw-and-vote/prompts";
import { Prompt } from "@jackbox/types";
import { roomFixture } from "@jackbox/types/testing";
import { validGameCategories } from "../../src/platform/game.ts";

test("bilingual catalog has distinct text, category coverage and isolated adult prompts", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../../../catalog.json", import.meta.url), "utf8"));
  assert.ok(Array.isArray(raw));
  const prompts = raw.map((entry) => Prompt.parse(entry));
  assert.ok(prompts.length >= 500);
  for (const key of ["id", "sv", "en"] as const) {
    const values = prompts.map((p) => p[key].normalize("NFC").toLocaleLowerCase());
    assert.equal(new Set(values).size, prompts.length, `duplicate ${key}`);
  }
  for (const category of ["easy", "absurd", "situations", "fantasy", "games", "kids", "adult"])
    assert.ok(prompts.filter((p) => p.categories.includes(category)).length >= 20, category);
  for (const prompt of prompts) {
    assert.equal(prompt.adult, prompt.categories.includes("adult"));
    if (prompt.adult) assert.ok(!prompt.categories.includes("kids"));
  }
  const settings = roomFixture().settings;
  assert.equal(validGameCategories(settings), true);
  assert.equal(validGameCategories({ ...settings, categories: ["1", "1"] }), false);
  assert.equal(validGameCategories({ ...settings, categories: ["unknown"] }), false);
  assert.equal(validGameCategories({ ...settings, categories: ["easy", "easy"] }), false);
  for (const locale of ["sv", "en"] as const) {
    const children = selectPromptChoices(prompts, { ...settings, promptLocale: locale, childFriendly: true,
      categories: ["easy", "absurd", "situations", "fantasy", "games", "kids"] }, [], () => 0.5);
    assert.ok(children.kind === "choices");
    assert.ok(children.options.every((p) => !p.adult));
    const adults = selectPromptChoices(prompts, { ...settings, promptLocale: locale, childFriendly: false,
      categories: ["adult"] }, [], () => 0.5);
    assert.ok(adults.kind === "choices");
    assert.ok(adults.options.every((p) => p.adult));
  }
});
