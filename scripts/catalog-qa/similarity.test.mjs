import assert from "node:assert/strict";
import test from "node:test";
import { findSimilar } from "./similarity.mjs";

test("ranks pairs by language and stable index with a bounded result", () => {
  const entries = [
    { id: "a", sv: "En katt spelar blå gitarr", en: "A cat plays blue guitar" },
    { id: "b", sv: "Katt spelar blå gitarr", en: "Cat plays blue guitar" },
    { id: "c", sv: "Katt spelar blå gitarr", en: "Cat plays blue guitar" },
    { id: "d", sv: "En hund sover", en: "A dog sleeps" },
  ];
  const result = findSimilar(entries, 2);
  assert.equal(result.total, 6);
  assert.deepEqual(result.pairs.map(({ locale, first, second, score }) => [locale, first, second, score]),
    [["en", 0, 1, 1], ["en", 0, 2, 1]]);
});

test("short or unrelated texts do not generate suggestions", () => {
  assert.equal(findSimilar([{ sv: "En katt", en: "A cat" }, { sv: "Katt", en: "Cat" }]).total, 0);
  assert.throws(() => findSimilar([], 101));
});
