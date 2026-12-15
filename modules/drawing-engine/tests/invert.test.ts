import { channelTable, transformColor } from "../src/filters/invert.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAWING_ENGINE_VERSION, DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { encodePenJournal, restorePenJournal } from "../src/storage/journal.ts";

const target = LayerId.parse(crypto.randomUUID());
const origin = { x: 0, y: 0, pressure: 1 };
const invert = { target, preset: "invert", intensity: 1 } as const;
function fixture(locked = false, engineVersion: "0.1.0" | "0.2.0" | "0.3.0" | "0.4.0" | "0.5.0" | "0.6.0" | "0.7.0" | "0.8.0" = "0.1.0") {
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion,
    revision: 0,
    width: 2,
    height: 1,
    background: "#00000000",
    committedFilters: [],
    orderedLayers: [{ id: target, name: "1", locked, visible: true, opacity: 1, blendMode: "normal" }],
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision: engine.getDocumentMeta().revision,
      kind,
      payload,
    });
  }
  function dot(color = "#12345680") {
    assert.ok(engine.setTool({ tool: "pen", layerId: target, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const)
      assert.ok(engine.input({ kind, pointerId: 1, point: origin }).ok);
  }
  return { engine, ops, initial, dot, operation };
}

test("D05 filter removal preserves other layers and survives history and journal", async () => {
  const { engine, ops, initial, dot, operation } = fixture(false, "0.5.0");
  dot("#ff000080");
  assert.ok(engine.applyOperation(operation("filterApply", invert)).ok);
  const second = LayerId.parse(crypto.randomUUID());
  assert.ok(engine.applyOperation(operation("layerCreate", { id: second, name: "2" })).ok);
  const secondFilter = { target: second, preset: "grayscale", intensity: 1 } as const;
  assert.ok(engine.applyOperation(operation("filterApply", secondFilter)).ok);
  assert.ok(engine.applyOperation(operation("filterApply", { target, preset: "contrast", intensity: 0.5 })).ok);
  const before = engine.sampleColor(origin);
  assert.ok(engine.previewFilter(invert).ok);
  assert.ok(engine.applyOperation(operation("filterRemove", { index: 0 })).ok);
  assert.equal(engine.commitFilter().ok, false);
  assert.deepEqual(engine.getDocumentMeta().committedFilters, [secondFilter, { target, preset: "contrast", intensity: 0.5 }]);
  const after = engine.sampleColor(origin);
  assert.notEqual(after, before);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), before);
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(origin), after);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.deepEqual(restored.engine.getDocumentMeta().committedFilters, engine.getDocumentMeta().committedFilters);
  assert.equal(restored.engine.sampleColor(origin), after);
  assert.equal(engine.applyOperation(operation("filterRemove", { index: 63 })).ok, false);
  assert.ok(engine.applyOperation(operation("layerLock", { layerId: target, locked: true })).ok);
  assert.deepEqual(engine.applyOperation(operation("filterRemove", { index: 1 })), { ok: false, code: "locked" });
});

test("D05 filter removal requires engine version 0.5", () => {
  for (const version of ["0.1.0", "0.2.0", "0.3.0", "0.4.0"] as const) {
    const { engine, operation } = fixture(false, version);
    assert.ok(engine.applyOperation(operation("filterApply", invert)).ok);
    assert.equal(engine.applyOperation(operation("filterRemove", { index: 0 })).ok, false);
    assert.equal(engine.getDocumentMeta().committedFilters.length, 1);
  }
});

test("D05 sepia preserves alpha and survives preview, history and journal replay", async () => {
  const { engine, ops, initial, dot } = fixture(false, DRAWING_ENGINE_VERSION);
  dot("#ff000080");
  const sepia = { target, preset: "sepia", intensity: 1 } as const;
  const revision = engine.getDocumentMeta().revision;
  assert.ok(engine.previewFilter(sepia).ok);
  assert.equal(engine.sampleColor(origin), "#64594580");
  assert.equal(engine.getDocumentMeta().revision, revision);
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(origin), "#ff000080");
  assert.ok(engine.previewFilter({ ...sepia, intensity: 0.5 }).ok);
  assert.equal(engine.sampleColor(origin), "#b22d2380");
  engine.cancelFilterPreview();
  assert.ok(engine.previewFilter(sepia).ok);
  assert.ok(engine.commitFilter().ok);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), "#ff000080");
  assert.ok(engine.redo().ok);
  const viewer = createPenDocument(initial);
  for (const op of ops) assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  for (const copy of [engine, viewer, restored.engine]) assert.equal(copy.sampleColor(origin), "#64594580");
});

test("D05 older documents retain grayscale support and reject sepia", () => {
  for (const version of ["0.1.0", "0.2.0"] as const) {
    const { engine, operation } = fixture(false, version);
    const sepia = { target, preset: "sepia", intensity: 1 } as const;
    assert.equal(engine.previewFilter(sepia).ok, false);
    assert.equal(engine.applyOperation(operation("filterApply", sepia)).ok, false);
    assert.equal(engine.previewFilter({ target, preset: "grayscale", intensity: 1 }).ok, version === "0.2.0");
  }
});

test("D05 grayscale uses deterministic RGB luma, preserves alpha and survives history replay", async () => {
  const { engine, ops, initial, dot } = fixture(false, DRAWING_ENGINE_VERSION);
  dot("#ff000080");
  const before = engine.getDocumentMeta();
  const grayscale = { target, preset: "grayscale", intensity: 1 } as const;
  assert.ok(engine.previewFilter(grayscale).ok);
  assert.equal(engine.sampleColor(origin), "#4c4c4c80");
  assert.equal(engine.getDocumentMeta().revision, before.revision);
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(origin), "#ff000080");
  assert.ok(engine.previewFilter({ ...grayscale, intensity: 0.5 }).ok);
  assert.equal(engine.sampleColor(origin), "#a6262680");
  engine.cancelFilterPreview();
  assert.ok(engine.previewFilter(grayscale).ok);
  assert.ok(engine.commitFilter().ok);
  assert.equal(ops.at(-1)?.kind, "filterApply");
  assert.equal(engine.sampleColor(origin), "#4c4c4c80");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), "#ff000080");
  assert.ok(engine.redo().ok);

  const chained = { target, preset: "invert", intensity: 1 } as const;
  assert.ok(engine.previewFilter(chained).ok);
  assert.equal(engine.sampleColor(origin), "#b3b3b380");
  engine.cancelFilterPreview();

  const viewer = createPenDocument(initial);
  for (const op of ops)
    assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  for (const copy of [engine, viewer, restored.engine]) {
    assert.deepEqual(copy.getDocumentMeta().committedFilters, [grayscale]);
    assert.equal(copy.sampleColor(origin), "#4c4c4c80");
  }
});

test("D05 grayscale rounds an exact Rec. 601 half tie upward", () => {
  const { engine, dot } = fixture(false, DRAWING_ENGINE_VERSION);
  dot("#0000faff");
  assert.ok(engine.previewFilter({ target, preset: "grayscale", intensity: 1 }).ok);
  assert.equal(engine.sampleColor(origin), "#1d1d1dff");
});

test("D05 grayscale operations require the newer drawing engine version", () => {
  const old = fixture();
  old.dot("#ff0000ff");
  assert.equal(old.engine.previewFilter({ target, preset: "grayscale", intensity: 1 }).ok, false);
  const current = fixture(false, DRAWING_ENGINE_VERSION);
  current.dot("#ff0000ff");
  assert.ok(current.engine.previewFilter({ target, preset: "grayscale", intensity: 1 }).ok);
});

test("D05 preview derives from raw RGBA, preserves transparency and never enters history", () => {
  const { engine, ops, dot } = fixture();
  dot();
  const before = engine.getDocumentMeta();
  for (const [intensity, expected] of [
    [1, "#edcba980"],
    [1, "#edcba980"],
    [0.5, "#80808080"],
    [0, "#12345680"],
    [0.25, "#495a6b80"],
  ] as const) {
    assert.ok(engine.previewFilter({ ...invert, intensity }).ok);
    assert.equal(engine.sampleColor(origin), expected);
    assert.equal(engine.sampleColor({ x: 1, y: 0 }), "#00000000");
  }
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(origin), "#12345680");
  assert.equal(engine.commitFilter().ok, false);
  assert.deepEqual(engine.getDocumentMeta(), before);
  assert.equal(ops.length, 1);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), "#00000000");
});

test("D05 filter is one journaled operation across undo, redo, replay and recovery", async () => {
  const { engine, ops, initial, dot } = fixture();
  dot();
  assert.ok(engine.previewFilter(invert).ok);
  assert.ok(engine.commitFilter().ok);
  assert.equal(engine.commitFilter().ok, false);
  assert.equal(ops.length, 2);
  assert.equal(ops[1]?.kind, "filterApply");
  assert.equal(engine.sampleColor(origin), "#edcba980");
  assert.ok(engine.undo().ok);
  assert.deepEqual(engine.getDocumentMeta().committedFilters, []);
  assert.equal(engine.sampleColor(origin), "#12345680");
  assert.ok(engine.redo().ok);
  const viewer = createPenDocument(initial);
  for (const op of ops)
    assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  for (const copy of [engine, viewer, restored.engine]) {
    assert.deepEqual(copy.getDocumentMeta().committedFilters, [invert]);
    assert.equal(copy.sampleColor(origin), "#edcba980");
    assert.ok(copy.previewFilter(invert).ok);
    assert.equal(copy.sampleColor(origin), "#12345680");
    copy.cancelFilterPreview();
    assert.ok(copy.undo().ok);
    assert.equal(copy.sampleColor(origin), "#12345680");
  }
});

test("D05 applies only to the chosen layer before opacity and rejects stale preview", () => {
  const { engine, dot, operation } = fixture();
  dot("#ff0000ff");
  const id = LayerId.parse(crypto.randomUUID());
  assert.ok(engine.applyOperation(operation("layerCreate", { id, name: "top" })).ok);
  assert.ok(
    engine.applyOperation(operation("fill", { layerId: id, at: origin, tolerance: 0, color: "#0000ffff" }))
      .ok,
  );
  assert.ok(engine.applyOperation(operation("layerOpacity", { layerId: id, opacity: 0.5 })).ok);
  assert.ok(engine.previewFilter(invert).ok);
  assert.equal(engine.sampleColor(origin), "#0080ffff");
  assert.ok(engine.applyOperation(operation("layerVisibility", { layerId: id, visible: false })).ok);
  assert.equal(engine.commitFilter().ok, false);
  assert.deepEqual(engine.getDocumentMeta().committedFilters, []);
  assert.equal(engine.sampleColor(origin), "#ff0000ff");
});

test("D05 rejects unsupported targets and presets, invalid intensity and locked writes", () => {
  const { engine, operation } = fixture();
  for (const payload of [
    { ...invert, target: "composite" as const },
    { ...invert, target: LayerId.parse(crypto.randomUUID()) },
    { ...invert, preset: "sepia" as const },
  ]) {
    assert.equal(engine.previewFilter(payload).ok, false);
    assert.equal(engine.applyOperation(operation("filterApply", payload)).ok, false);
  }
  for (const intensity of [NaN, -0.01, 1.01, Infinity])
    assert.equal(engine.previewFilter({ ...invert, intensity }).ok, false);
  assert.equal(engine.getDocumentMeta().revision, 0);
  const locked = fixture(true);
  const op = locked.operation("filterApply", invert);
  assert.deepEqual(locked.engine.previewFilter(invert), { ok: false, code: "locked" });
  assert.deepEqual(locked.engine.applyOperation(op), { ok: false, code: "locked" });
  assert.ok(locked.engine.replay({ operation: op, resultingRevision: 1 }).ok);
  assert.deepEqual(locked.engine.getDocumentMeta().committedFilters, [invert]);
});

test("D05 rejects the 65th filter without changing revision", () => {
  const { engine, operation } = fixture();
  for (let i = 0; i < 64; i++) assert.ok(engine.applyOperation(operation("filterApply", invert)).ok);
  assert.deepEqual(engine.previewFilter(invert), { ok: false, code: "quota" });
  assert.deepEqual(engine.applyOperation(operation("filterApply", invert)), { ok: false, code: "quota" });
  assert.equal(engine.getDocumentMeta().revision, 64);
});

test("D05 top layer preview reuses holes and falls back on mixed alpha without changing bytes", async () => {
  const { engine, operation, initial, ops } = fixture();
  const top = LayerId.parse(crypto.randomUUID());
  const right = { ...origin, x: 1 };
  const pixels = (source: typeof engine) => [source.sampleColor(origin), source.sampleColor(right)];
  function mark(layerId: LayerId, color: string, point: typeof origin) {
    assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  }
  mark(target, "#112233ff", right);
  assert.ok(engine.applyOperation(operation("layerCreate", { id: top, name: "top" })).ok);
  mark(top, "#012345ff", origin);
  for (const intensity of [0.25, 1, 0, 1]) {
    assert.ok(engine.previewFilter({ ...invert, target: top, intensity }).ok);
    assert.equal(pixels(engine)[1], "#112233ff");
  }
  assert.deepEqual(pixels(engine), ["#fedcbaff", "#112233ff"]);
  engine.cancelFilterPreview();
  assert.deepEqual(pixels(engine), ["#012345ff", "#112233ff"]);
  // A lower-layer edit invalidates cached holes even when the target id stays the same.
  mark(target, "#445566ff", right);
  assert.ok(engine.previewFilter({ ...invert, target: top }).ok);
  assert.deepEqual(pixels(engine), ["#fedcbaff", "#445566ff"]);
  engine.cancelFilterPreview();
  mark(top, "#ab34cd80", right);
  for (const intensity of [0.25, 0.5, 1]) {
    assert.ok(engine.previewFilter({ ...invert, target: top, intensity }).ok);
    const preview = pixels(engine);
    assert.ok(engine.commitFilter().ok);
    assert.deepEqual(pixels(engine), preview);
    const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
    assert.deepEqual(pixels(restored.engine), preview);
    assert.ok(engine.undo().ok);
    assert.ok(engine.redo().ok);
    assert.deepEqual(pixels(engine), preview);
  }
});

test("D05 opacity and visibility edits invalidate a rendered top preview", () => {
  const { engine, operation, dot } = fixture();
  dot("#112233ff");
  assert.ok(engine.previewFilter(invert).ok);
  assert.equal(engine.sampleColor(origin), "#eeddccff");
  assert.ok(engine.applyOperation(operation("layerOpacity", { layerId: target, opacity: 0.5 })).ok);
  assert.equal(engine.commitFilter().ok, false);
  assert.equal(engine.sampleColor(origin), "#11223380");
  assert.ok(engine.previewFilter(invert).ok);
  assert.equal(engine.sampleColor(origin), "#eeddcc80");
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(origin), "#11223380");
  assert.ok(engine.previewFilter(invert).ok);
  assert.equal(engine.sampleColor(origin), "#eeddcc80");
  assert.ok(engine.applyOperation(operation("layerVisibility", { layerId: target, visible: false })).ok);
  assert.equal(engine.commitFilter().ok, false);
  assert.equal(engine.sampleColor(origin), "#00000000");
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), "#11223380");
});


test("D05 contrast preserves alpha and survives preview, history and journal replay", async () => {
  const { engine, ops, initial, dot } = fixture(false, "0.4.0");
  dot("#c8643280");
  const contrast = { target, preset: "contrast", intensity: 1 } as const;
  const revision = engine.getDocumentMeta().revision;
  assert.ok(engine.previewFilter(contrast).ok);
  assert.equal(engine.sampleColor(origin), "#ff490080");
  assert.equal(engine.getDocumentMeta().revision, revision);
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(origin), "#c8643280");
  assert.ok(engine.previewFilter({ ...contrast, intensity: 0 }).ok);
  assert.equal(engine.sampleColor(origin), "#c8643280");
  engine.cancelFilterPreview();
  assert.ok(engine.previewFilter(contrast).ok);
  assert.ok(engine.commitFilter().ok);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), "#c8643280");
  assert.ok(engine.redo().ok);
  const viewer = createPenDocument(initial);
  for (const op of ops) assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  for (const copy of [engine, viewer, restored.engine]) assert.equal(copy.sampleColor(origin), "#ff490080");
});

test("D05 earlier versions reject contrast and retain previous filters", () => {
  for (const version of ["0.1.0", "0.2.0", "0.3.0"] as const) {
    const { engine, operation } = fixture(false, version);
    const contrast = { target, preset: "contrast", intensity: 1 } as const;
    assert.equal(engine.previewFilter(contrast).ok, false);
    assert.equal(engine.applyOperation(operation("filterApply", contrast)).ok, false);
    assert.equal(engine.previewFilter({ target, preset: "grayscale", intensity: 1 }).ok, version !== "0.1.0");
    engine.cancelFilterPreview();
    assert.equal(engine.previewFilter({ target, preset: "sepia", intensity: 1 }).ok, version === "0.3.0");
  }
});

test("D05 channel tables match rounded contrast and invert in either order", () => {
  const apply = (value: number, preset: "invert" | "contrast", intensity: number) => preset === "invert"
    ? Math.round(value + intensity * (255 - 2 * value))
    : Math.round(Math.min(255, Math.max(0, 127.5 + (value - 127.5) * (1 + intensity))));
  for (const first of ["invert", "contrast"] as const)
    for (const second of ["invert", "contrast"] as const)
      for (const a of [0, 0.125, 0.5, 1])
        for (const b of [0, 0.125, 0.5, 1]) {
          const table = channelTable(target, [{ target, preset: first, intensity: a }], { target, preset: second, intensity: b });
          assert.ok(table instanceof Uint8Array);
          for (let value = 0; value < 256; value++) {
            const expected = apply(apply(value, first, a), second, b);
            assert.equal(table[value], expected);
            assert.deepEqual(transformColor(table, value, value, value), [expected, expected, expected]);
          }
        }
});

test("D05 mixed color filters retain ordered RGB processing", () => {
  for (const preset of ["grayscale", "sepia"] as const) {
    const filters = [{ target, preset: "contrast", intensity: 0.5 }, { target, preset, intensity: 1 },
      { target, preset: "invert", intensity: 0.25 }] as const;
    const table = channelTable(target, filters);
    assert.ok(table && !(table instanceof Uint8Array));
    assert.deepEqual(table.filters, filters);
    let sequential: readonly [number, number, number] = [31, 127, 220];
    for (const filter of filters)
      sequential = transformColor({ kind: "rgb", filters: [filter] }, sequential[0], sequential[1], sequential[2]);
    assert.deepEqual(transformColor(table, 31, 127, 220), sequential);
  }
});

test("D05 vivid preserves alpha and survives preview, history and journal", async () => {
  const { engine, ops, initial, dot, operation } = fixture(false, "0.7.0");
  dot("#c8643280");
  const vivid = { target, preset: "vivid", intensity: 1 } as const;
  const revision = engine.getDocumentMeta().revision;
  assert.ok(engine.previewFilter(vivid).ok);
  assert.equal(engine.sampleColor(origin), "#ff4c0080");
  assert.equal(engine.getDocumentMeta().revision, revision);
  engine.cancelFilterPreview();
  assert.equal(engine.sampleColor(origin), "#c8643280");
  assert.ok(engine.previewFilter({ ...vivid, intensity: 0.5 }).ok);
  assert.equal(engine.sampleColor(origin), "#ee580d80");
  engine.cancelFilterPreview();
  assert.ok(engine.previewFilter(vivid).ok);
  assert.ok(engine.commitFilter().ok);
  assert.ok(engine.undo().ok);
  assert.equal(engine.sampleColor(origin), "#c8643280");
  assert.ok(engine.redo().ok);
  assert.equal(engine.sampleColor(origin), "#ff4c0080");
  assert.ok(engine.applyOperation(operation("filterRemove", { index: 0 })).ok);
  assert.equal(engine.sampleColor(origin), "#c8643280");
  assert.ok(engine.undo().ok);
  const restored = await restorePenJournal(await encodePenJournal(initial, ops), initial.drawingId);
  assert.equal(restored.engine.sampleColor(origin), "#ff4c0080");
});

test("D05 vivid requires engine version 0.7", () => {
  for (const version of ["0.1.0", "0.2.0", "0.3.0", "0.4.0", "0.5.0", "0.6.0"] as const) {
    const { engine, operation } = fixture(false, version);
    const vivid = { target, preset: "vivid", intensity: 1 } as const;
    assert.equal(engine.previewFilter(vivid).ok, false);
    assert.equal(engine.applyOperation(operation("filterApply", vivid)).ok, false);
  }
});
