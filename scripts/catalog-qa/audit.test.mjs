import assert from "node:assert/strict";
import test from "node:test";
import { auditCatalog } from "./audit.mjs";

const prompt = (overrides = {}) => ({
  id: "cat", sv: "En katt", en: "A cat", categories: ["easy", "kids"], adult: false, ...overrides,
});

test("valid entries remain available for human review", () => {
  const result = auditCatalog([prompt()]);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.review[0].reasons, ["language-and-suitability"]);
});

test("reports normalized duplicates and category conflicts", () => {
  const result = auditCatalog([
    prompt(),
    prompt({ id: "dog", sv: "  EN KATT ", en: "A dog", categories: ["adult", "kids"], adult: true }),
  ]);
  assert.ok(result.findings.some((f) => f.code === "duplicate-of-0" && f.field === "sv"));
  assert.ok(result.findings.some((f) => f.code === "text-whitespace-or-control"));
  assert.ok(result.findings.some((f) => f.code === "adult-category-mismatch"));
});

test("handles malformed data and flags content for review without rejecting it", () => {
  assert.equal(auditCatalog(null).findings[0].code, "catalog-not-array");
  assert.ok(auditCatalog([null, prompt({ categories: ["unknown"], sv: "" })]).findings.length >= 3);
  const result = auditCatalog([prompt({ sv: "En berusad trollkarl", en: "A tipsy wizard", categories: ["adult"], adult: true })]);
  assert.deepEqual(result.findings, []);
  assert.ok(result.review[0].reasons.includes("content-word"));
});
