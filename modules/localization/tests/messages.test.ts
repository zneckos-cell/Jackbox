import assert from "node:assert/strict";
import test from "node:test";
import { accountMessages, drawingMessages, guestMessages, heartbeatMessages, profileMessages, studioMessages } from "../index.ts";

for (const [name, messages] of Object.entries({ accountMessages, drawingMessages, guestMessages, heartbeatMessages, profileMessages, studioMessages })) {
  test(`${name} has matching nonempty Swedish and English translations`, () => {
    assert.deepEqual(Object.keys(messages.sv).sort(), Object.keys(messages.en).sort());
    for (const [locale, entries] of Object.entries(messages)) {
      for (const [key, value] of Object.entries(entries)) {
        assert.ok(typeof value === "string" && value.trim().length > 0, `${name}.${locale}.${key}`);
      }
    }
  });
}
