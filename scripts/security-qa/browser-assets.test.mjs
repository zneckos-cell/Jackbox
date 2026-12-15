import assert from "node:assert/strict";
import test from "node:test";
import { scanText } from "./browser-assets.mjs";

test("detects synthetic credentials without returning their values", () => {
  const jwt = [
    Buffer.from('{"alg":"HS256"}').toString("base64url"),
    Buffer.from('{"role":"service_role"}').toString("base64url"),
    "signature",
  ].join(".");
  const samples = [
    ["private-key", "-----BEGIN PRIVATE KEY-----"],
    ["secret-key", `sb_secret_${"x".repeat(24)}`],
    ["database-credential", "postgresql://test:synthetic-password@localhost/db"],
    ["server-secret-literal", 'JACKBOX_GUEST_SECRET="synthetic-value"'],
    ["server-env-access", "process.env.DATABASE_URL"],
    ["privileged-jwt", jwt],
  ];
  for (const [rule, sample] of samples) {
    const findings = scanText(sample);
    assert.ok(findings.some((finding) => finding.rule === rule));
    for (const finding of findings) assert.deepEqual(Object.keys(finding).sort(), ["offset", "rule"]);
  }
});

test("allows public identifiers and public anonymous tokens", () => {
  const jwt = [
    Buffer.from('{"alg":"HS256"}').toString("base64url"),
    Buffer.from('{"role":"anon"}').toString("base64url"),
    "signature",
  ].join(".");
  assert.deepEqual(scanText(`const label = "DATABASE_URL"; const token = "${jwt}";`), []);
});
