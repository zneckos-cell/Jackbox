import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStudioSize } from "../src/studio-size.ts";

test("studio sizes accept whole document dimensions within the area limit", () => {
  assert.deepEqual(parseStudioSize(" 1920 ", "1080"), { width: 1920, height: 1080 });
  assert.deepEqual(parseStudioSize("1", "1"), { width: 1, height: 1 });
  assert.deepEqual(parseStudioSize("4096", "2160"), { width: 4096, height: 2160 });
  assert.deepEqual(parseStudioSize("2160", "4096"), { width: 2160, height: 4096 });
});

test("studio sizes reject invalid dimensions and excessive area", () => {
  for (const value of ["", " ", "0", "-1", "1.5", "1e3", "4097", "Infinity", "abc", "99999999999"]) {
    assert.equal(parseStudioSize(value, "1"), null);
    assert.equal(parseStudioSize("1", value), null);
  }
  assert.equal(parseStudioSize("4096", "2161"), null);
  assert.equal(parseStudioSize("4096", "4096"), null);
});
