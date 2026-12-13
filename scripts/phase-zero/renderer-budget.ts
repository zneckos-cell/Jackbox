import assert from "node:assert/strict";

// Raw pixel counts and traffic assumptions, not measured browser memory or billing.
const layer = 1920 * 1080 * 4;
const undoBytes = 100 * 2 * 64 * 64 * 4;
assert.equal(layer, 8_294_400);
assert.equal(undoBytes, 3_276_800);
assert.ok(undoBytes < layer);
for (const layers of [1, 5, 20]) {
  console.log({ layers, rawLayerBytes: layers * layer, fullCopies100: 100 * layers * layer, undoBytes });
}
for (const artists of [2, 5, 12]) {
  const spectators = 4;
  const batchesPerSecond = 10;
  const seconds = 180;
  const rounds = artists;
  const perSecond = (artists + spectators) * batchesPerSecond;
  const messages = perSecond * seconds * rounds;
  const finalBytes = artists * rounds * 1024 * 1024;
  assert.ok(Number.isSafeInteger(messages) && messages > 0);
  console.log({ artists, spectators, perSecond, messages, finalBytes });
}
