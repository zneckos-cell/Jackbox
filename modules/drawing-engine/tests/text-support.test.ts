import assert from "node:assert/strict";
import { test } from "node:test";
import { glyph, supportsText } from "../src/tools/text/font.ts";

test("D01 text support matches bitmap glyphs after NFC normalization", () => {
  for (const text of ["", "Hej ÅÄÖ åäö!", "ÉéÜü", "A\u030a", "123 – …"]) {
    assert.equal(supportsText(text), true, text);
  }
  for (const text of ["🙂", "你好", "a\n", "a\u0301", "A🙂B"]) {
    assert.equal(supportsText(text), false, text);
  }
  assert.notEqual(glyph("Å"), glyph("🙂"));
});
