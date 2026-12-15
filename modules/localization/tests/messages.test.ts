import assert from "node:assert/strict";
import test from "node:test";
import { accountMessages, drawingMessages, guestMessages, heartbeatMessages, profileMessages, studioMessages } from "../index.ts";

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map((match) => match[1] as string).sort();
}

test("placeholder comparison detects missing, extra and repeated variables", () => {
  assert.deepEqual(placeholders("{name} {index}"), placeholders("{index} {name}"));
  assert.notDeepEqual(placeholders("{name}"), placeholders("{name} {index}"));
  assert.notDeepEqual(placeholders("{name} {name}"), placeholders("{name}"));
});

for (const [name, messages] of Object.entries({ accountMessages, drawingMessages, guestMessages, heartbeatMessages, profileMessages, studioMessages })) {
  test(`${name} has matching nonempty Swedish and English translations`, () => {
    assert.deepEqual(Object.keys(messages.sv).sort(), Object.keys(messages.en).sort());
    for (const [locale, entries] of Object.entries(messages)) {
      for (const [key, value] of Object.entries(entries)) {
        assert.ok(typeof value === "string" && value.trim().length > 0, `${name}.${locale}.${key}`);
      }
    }
  });

  test(`${name} has matching interpolation variables`, () => {
    const english = new Map(Object.entries(messages.en));
    for (const [key, swedish] of Object.entries(messages.sv)) {
      const translation = english.get(key);
      assert.equal(typeof translation, "string", `${name}.en.${key}`);
      assert.deepEqual(placeholders(swedish), placeholders(translation as string), `${name}.${key}`);
    }
  });
}
