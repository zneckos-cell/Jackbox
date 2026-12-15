import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyJournalBudget, MAX_JOURNAL_BYTES, MAX_JOURNAL_OPERATIONS } from "../src/storage/journal-budget.ts";

test("D03 journal budget warns at three quarters and reaches full at either limit", () => {
  assert.equal(MAX_JOURNAL_BYTES, 8388608);
  assert.equal(MAX_JOURNAL_OPERATIONS, 10000);
  assert.equal(classifyJournalBudget(0, 0), "normal");
  assert.equal(classifyJournalBudget(MAX_JOURNAL_BYTES * 0.75 - 1, 7499), "normal");
  assert.equal(classifyJournalBudget(MAX_JOURNAL_BYTES * 0.75, 0), "warning");
  assert.equal(classifyJournalBudget(0, 7500), "warning");
  assert.equal(classifyJournalBudget(MAX_JOURNAL_BYTES, 0), "full");
  assert.equal(classifyJournalBudget(0, 10001), "full");
});

test("D03 journal budget rejects invalid measurements", () => {
  for (const invalid of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => classifyJournalBudget(invalid, 0), RangeError);
    assert.throws(() => classifyJournalBudget(0, invalid), RangeError);
  }
});
