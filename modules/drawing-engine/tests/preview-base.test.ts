import assert from "node:assert/strict";
import { test } from "node:test";
import { DrawingDocument, DrawingOperation, LayerId } from "@jackbox/types/drawing";
import { createPenDocument } from "../src/index.ts";
import { channelTable } from "../src/filters/invert.ts";
import { UniformBlend } from "../src/filters/uniform-blend.ts";
import { Raster } from "../src/raster.ts";

function rendered(raster: Raster) {
  let result: Uint8ClampedArray | undefined;
  raster.render({
    createImageData: () => ({ data: new Uint8ClampedArray(raster.bytes.length) }),
    putImageData: (image: ImageData) => {
      result = image.data.slice();
    },
  } as unknown as CanvasRenderingContext2D);
  assert.ok(result);
  return result;
}

test("D05 cached base matches unrounded composition for all alpha and channel bytes", () => {
  const base = new Raster(256, 256, "#00000000");
  const source = new Raster(256, 256, "#00000000");
  const output = new Raster(256, 256, "#d3a817ff");
  const reference = new Raster(256, 256, "#d3a817ff");
  base.hasContent = source.hasContent = true;
  for (let alpha = 0; alpha < 256; alpha++) {
    for (let value = 0; value < 256; value++) {
      const i = (alpha * 256 + value) * 4;
      source.bytes.set([value, 255 - value, (value * 37) % 256, alpha], i);
      base.bytes.set([255 - value, alpha, (value * 17) % 256, value % 3 ? 255 : 0], i);
    }
  }
  const lower = [{ raster: base, opacity: 1, table: Uint8Array.from({ length: 256 }, (_, c) => 255 - c) }];
  assert.ok(output.cacheOpaqueBase(lower));
  for (const intensity of [0, 0.3, 0.5, 1, 0.8]) {
    const table = Uint8Array.from({ length: 256 }, (_, c) => Math.round(c + intensity * (255 - 2 * c)));
    reference.recompose([...lower, { raster: source, opacity: 1, table }]);
    output.previewOverOpaque(source, table);
    assert.deepEqual(rendered(output), rendered(reference));
  }
});

test("D05 cached stack preserves a filtered lower pixel through a hole and an opaque override", () => {
  const bottom = new Raster(2, 1, "#00000000");
  const middle = new Raster(2, 1, "#00000000");
  const top = new Raster(2, 1, "#00000000");
  bottom.hasContent = middle.hasContent = top.hasContent = true;
  bottom.bytes.set([10, 20, 30, 255, 40, 50, 60, 255]);
  middle.bytes.set([0, 0, 0, 0, 210, 170, 140, 255]);
  top.bytes.set([50, 90, 130, 127, 60, 80, 120, 128]);
  const target = LayerId.parse(crypto.randomUUID());
  const table = channelTable(target, [{ target, preset: "invert", intensity: 1 }]);
  assert.ok(table);
  const lower = [
    { raster: bottom, opacity: 1, table },
    { raster: middle, opacity: 1 },
  ];
  const output = new Raster(2, 1, "#ffffffff");
  const reference = new Raster(2, 1, "#ffffffff");
  assert.ok(output.cacheOpaqueBase(lower));
  output.previewOverOpaque(top, table);
  reference.recompose([...lower, { raster: top, opacity: 1, table }]);
  assert.deepEqual(rendered(output), rendered(reference));
});

test("D05 a translucent background, pixel or layer cannot enter the opaque cache", () => {
  const base = new Raster(2, 1, "#00000000");
  base.hasContent = true;
  base.bytes.set([255, 0, 0, 255, 1, 2, 3, 254]);
  const lower = [{ raster: base, opacity: 1 }];
  const output = new Raster(2, 1, "#ffffffff");
  assert.equal(output.cacheOpaqueBase(lower), false);
  base.bytes[7] = 255;
  assert.equal(output.cacheOpaqueBase([{ raster: base, opacity: 0.99 }]), false);
  for (const background of ["#00000000", "#112233fe"]) {
    const transparent = new Raster(2, 1, background);
    assert.equal(transparent.cacheOpaqueBase(lower), false);
  }
  assert.ok(output.cacheOpaqueBase(lower));
});

test("D05 edits and history invalidate the base of a mixed top preview", () => {
  const base = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width: 2,
    height: 1,
    background: "#fefdfcff",
    committedFilters: [],
    orderedLayers: [base, top].map((id, index) => ({
      id,
      name: String(index),
      visible: true,
      opacity: 1,
      locked: false,
      blendMode: "normal",
    })),
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  const origin = { x: 0, y: 0, pressure: 1 };
  const right = { x: 1, y: 0, pressure: 1 };
  function mark(layerId: LayerId, color: string) {
    assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
    for (const kind of ["down", "up"] as const)
      assert.ok(engine.input({ kind, pointerId: 1, point: origin }).ok);
  }
  function op(kind: string, payload: unknown) {
    return DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision: ops.length,
      kind,
      payload,
    });
  }
  const pixels = (copy: typeof engine) => [copy.sampleColor(origin), copy.sampleColor(right)];
  function compare() {
    // Committed filters always use the general compositor.
    for (const intensity of [0, 0.5, 1]) {
      const expected = createPenDocument(initial);
      for (const operation of ops)
        assert.ok(expected.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
      const payload = { target: top, preset: "invert" as const, intensity };
      assert.ok(engine.previewFilter(payload).ok);
      assert.ok(expected.applyOperation(op("filterApply", payload)).ok);
      assert.deepEqual(pixels(engine), pixels(expected));
      if (intensity !== 1) {
        const original = pixels(engine);
        assert.ok(engine.previewFilter(payload).ok);
        assert.deepEqual(pixels(engine), original);
      }
    }
  }
  mark(base, "#445566ff");
  mark(top, "#22334480");
  compare();
  mark(base, "#cc44aaff");
  compare();
  for (const [kind, payload] of [
    ["layerVisibility", { layerId: base, visible: false }],
    ["layerVisibility", { layerId: base, visible: true }],
    ["layerOpacity", { layerId: base, opacity: 0.5 }],
    ["layerOpacity", { layerId: base, opacity: 1 }],
    ["layerReorder", { layerId: top, index: 0 }],
    ["layerReorder", { layerId: top, index: 1 }],
  ] as const) {
    assert.ok(engine.applyOperation(op(kind, payload)).ok);
    assert.equal(engine.commitFilter().ok, false);
    compare();
  }
  const preview = pixels(engine);
  assert.ok(engine.commitFilter().ok);
  assert.deepEqual(pixels(engine), preview);
  assert.ok(engine.undo().ok);
  compare();
  engine.cancelFilterPreview();
  assert.ok(engine.redo().ok);
  assert.deepEqual(pixels(engine), preview);
});

test("D05 lower, middle and top previews match replay across opacity, holes and target switches", () => {
  const bottom = LayerId.parse(crypto.randomUUID());
  const middle = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width: 6,
    height: 3,
    background: "#ad6754ff",
    committedFilters: [],
    orderedLayers: [bottom, middle, top].map((id, i) => ({
      id,
      name: String(i),
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
    })),
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  const points = [0, 1, 2, 3, 4, 5].map((x) => ({ x: x / 5, y: 0, pressure: 1 }));
  function operation(kind: string, payload: unknown) {
    return DrawingOperation.parse({
      formatVersion: 1,
      drawingId: initial.drawingId,
      opId: crypto.randomUUID(),
      baseRevision: ops.length,
      kind,
      payload,
    });
  }
  for (const [index, point] of points.entries()) {
    for (const [layerId, color] of [
      [bottom, index % 2 ? "#213458ff" : "#21345800"],
      [middle, `#fb56c2${["00", "01", "7f", "80", "fe", "ff"][index]}`],
      [top, `#632dbe${["80", "00", "ff", "7f", "01", "fe"][index]}`],
    ] as const) {
      assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
      for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
    }
  }
  assert.ok(
    engine.applyOperation(operation("filterApply", { target: bottom, preset: "invert", intensity: 0.23 })).ok,
  );
  const pixels = (copy: typeof engine) =>
    [0, 0.5, 1].flatMap((y) => points.map((p) => copy.sampleColor({ x: p.x, y })));
  for (const [layerId, opacity] of [
    [top, 1],
    [top, 0.42],
    [middle, 0.7],
    [bottom, 0.49],
    [bottom, 0],
  ] as const) {
    assert.ok(engine.applyOperation(operation("layerOpacity", { layerId, opacity })).ok);
    comparePositions();
  }
  assert.ok(engine.applyOperation(operation("layerOpacity", { layerId: bottom, opacity: 1 })).ok);
  const before = pixels(engine);
  const filter = { target: middle, preset: "invert" as const, intensity: 0.73 };
  assert.ok(engine.previewFilter(filter).ok);
  const preview = pixels(engine);
  assert.notDeepEqual(preview, before);
  assert.ok(engine.commitFilter().ok);
  assert.deepEqual(pixels(engine), preview);
  const viewer = createPenDocument(initial);
  for (const op of ops)
    assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
  assert.deepEqual(viewer.getDocumentMeta().committedFilters.at(-1), filter);
  for (const copy of [engine, viewer]) {
    assert.deepEqual(pixels(copy), preview);
    assert.ok(copy.undo().ok);
    assert.deepEqual(pixels(copy), before);
    assert.ok(copy.redo().ok);
    assert.deepEqual(pixels(copy), preview);
  }

  assert.ok(engine.previewFilter({ target: middle, preset: "invert", intensity: 1 }).ok);
  pixels(engine);
  assert.ok(engine.applyOperation(operation("layerReorder", { layerId: bottom, index: 2 })).ok);
  assert.equal(engine.commitFilter().ok, false);
  comparePositions();
  assert.ok(engine.undo().ok);
  comparePositions();
  assert.ok(engine.redo().ok);
  comparePositions();

  function comparePositions() {
    const original = pixels(engine);
    for (const target of [middle, bottom, middle, top, middle]) {
      for (const intensity of [0, 0.5, 1, 0.31]) {
        const reference = createPenDocument(initial);
        for (const op of ops)
          assert.ok(reference.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
        const payload = { target, preset: "invert" as const, intensity };
        assert.ok(reference.applyOperation(operation("filterApply", payload)).ok);
        assert.ok(engine.previewFilter(payload).ok);
        assert.deepEqual(pixels(engine), pixels(reference));
      }
    }
    engine.cancelFilterPreview();
    assert.deepEqual(pixels(engine), original);
  }
});

test("D05 opaque composition matches the transparent path over all alpha/channel pairs", () => {
  const opaque = new Raster(256, 256, "#d3a817ff");
  const cached = new Raster(256, 256, "#112233ff");
  const general = new Raster(256, 256, "#00000000");
  const base = new Raster(256, 256, "#00000000");
  const first = new Raster(256, 256, "#00000000");
  const second = new Raster(256, 256, "#00000000");
  base.hasContent = first.hasContent = second.hasContent = true;
  for (let alpha = 0; alpha < 256; alpha++) {
    for (let value = 0; value < 256; value++) {
      const i = (alpha * 256 + value) * 4;
      base.bytes.set([211, 168, 23, 255], i);
      first.bytes.set([value, 255 - value, alpha, alpha], i);
      second.bytes.set([alpha, value, 255 - alpha, 255 - alpha], i);
    }
  }
  const background = { raster: base, opacity: 1 };
  assert.ok(cached.cacheOpaqueBase([background]));
  const target = LayerId.parse(crypto.randomUUID());
  const table = channelTable(target, [
    { target, preset: "invert", intensity: 0.21 },
    { target, preset: "invert", intensity: 1 },
  ]);
  assert.ok(table);
  for (const opacity of [0, Number.EPSILON, 1 / 255, 0.21, 0.5, 0.73, 1 - Number.EPSILON, 1]) {
    const a = { raster: first, opacity };
    const b = { raster: second, opacity: 0.63, table };
    for (const layers of [
      [a, b],
      [b, a],
    ]) {
      // Only the transparent path starts with an explicit opaque bottom layer.
      general.recompose([background, ...layers]);
      const reference = rendered(general);
      opaque.recompose(layers);
      cached.recompose(layers, undefined, true);
      assert.deepEqual(rendered(opaque), reference);
      assert.deepEqual(rendered(cached), reference);
    }
  }
});

test("D05 opacity preserves ties-to-even and partial backgrounds retain output alpha", () => {
  const source = new Raster(1, 1, "#00000000");
  source.hasContent = true;
  source.bytes.set([1, 3, 5, 255]);
  const layers = [{ raster: source, opacity: 0.5 }];
  for (const [background, expected] of [
    ["#000000ff", [0, 2, 2, 255]],
    ["#00000055", [1, 2, 4, 170]],
    ["#00000000", [1, 3, 5, 128]],
  ] as const) {
    const output = new Raster(1, 1, background);
    output.recompose(layers);
    assert.deepEqual(Array.from(rendered(output)), expected);
  }
});

test("D05 fractional and invisible top layers match full composition with and without a cacheable base", () => {
  const base = LayerId.parse(crypto.randomUUID());
  const top = LayerId.parse(crypto.randomUUID());
  const blank = LayerId.parse(crypto.randomUUID());
  const points = [0, 0.5, 1].map((x) => ({ x, y: 0, pressure: 1 }));
  for (const [background, lowerAlpha, lowerOpacity, topAlpha, hasHole] of [
    ["#345678ff", "ff", 1, "80", false],
    ["#345678ff", "ff", 1, "ff", false],
    ["#345678ff", "ff", 1, "80", true],
    ["#345678ff", "fe", 1, "80", true],
    ["#345678ff", "ff", 0.51, "80", true],
    ["#34567880", "ff", 1, "80", true],
  ] as const) {
    const engine = createPenDocument(
      DrawingDocument.parse({
        drawingId: crypto.randomUUID(),
        formatVersion: 1,
        engineVersion: "0.1.0",
        revision: 0,
        width: 3,
        height: 1,
        background,
        committedFilters: [],
        orderedLayers: [base, top].map((id, i) => ({
          id,
          name: String(i),
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: "normal",
        })),
      }),
    );
    // The viewer receives only committed operations and always uses full composition.
    const viewer = createPenDocument(engine.getDocumentMeta());
    engine.onCommittedOperation((operation) => {
      assert.ok(viewer.replay({ operation, resultingRevision: operation.baseRevision + 1 }).ok);
    });
    function apply(kind: string, payload: unknown) {
      const { drawingId, revision } = engine.getDocumentMeta();
      assert.ok(
        engine.applyOperation(
          DrawingOperation.parse({
            formatVersion: 1,
            drawingId,
            opId: crypto.randomUUID(),
            baseRevision: revision,
            kind,
            payload,
          }),
        ).ok,
      );
    }
    const pixels = () => points.map((p) => engine.sampleColor(p));
    for (const [layerId, color] of [
      [base, `#fedcba${lowerAlpha}`],
      [top, `#123456${topAlpha}`],
    ] as const) {
      assert.ok(engine.setTool({ tool: "pen", layerId, color, sizePx: 1 }).ok);
      const stroke = layerId === top ? points.slice(hasHole ? 1 : 0) : points.slice(0, 2);
      for (const point of stroke) {
        for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
      }
    }
    apply("layerOpacity", { layerId: base, opacity: lowerOpacity });
    for (const above of ["none", "empty", "partial"]) {
      if (above === "empty") apply("layerCreate", { id: blank, name: "blank" });
      if (above === "partial") {
        apply("fill", { layerId: blank, at: points[0], color: "#8c924981", tolerance: 0 });
      }
      for (const opacity of [0.42, 0.5, 0, 1]) {
        apply("layerOpacity", { layerId: top, opacity });
        const original = pixels();
        for (const intensity of [0.25, 1]) {
          assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity: 0 }).ok);
          assert.deepEqual(pixels(), original);
          engine.cancelFilterPreview();
          assert.deepEqual(pixels(), original);
          assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity: 0.75 }).ok);
          pixels();
          assert.ok(engine.previewFilter({ target: top, preset: "invert", intensity }).ok);
          const preview = pixels();
          if (opacity === 0) assert.deepEqual(preview, original);
          else assert.notDeepEqual(preview, original);
          assert.ok(engine.commitFilter().ok);
          assert.deepEqual(
            preview,
            points.map((point) => viewer.sampleColor(point)),
          );
          assert.deepEqual(pixels(), preview);
          assert.ok(engine.undo().ok);
          assert.deepEqual(pixels(), original);
        }
      }
    }
  }
});

test("D05 bounded middle resumes from unrounded prefix and falls back on wide or unknown rows", (t) => {
  const width = 11,
    height = 8;
  const layer = () => new Raster(width, height, "#00000000");
  const lower = layer(),
    target = layer(),
    first = layer(),
    second = layer();
  const actual = new Raster(width, height, "#235478ff");
  const reference = new Raster(width, height, "#235478ff");
  const cache = new UniformBlend();
  const lookup = Uint8Array.from({ length: 256 }, (_, c) => Math.round(c + 0.73 * (255 - 2 * c)));
  const layerId = LayerId.parse(crypto.randomUUID());
  const fill = (raster: Raster, color: string) =>
    raster.fill({ color, at: { x: 0, y: 0, pressure: 1 }, tolerance: 0, layerId });
  const dot = (raster: Raster, x: number, y: number, color: string) => {
    const point = { x: x / (width - 1), y: y / (height - 1), pressure: 1 };
    raster.draw({ tool: "pen", sizePx: 1, color }, point, point, new Uint8Array(width * height));
    raster.consumeDirtyBounds();
  };
  dot(lower, 0, 0, "#651284ff");
  dot(lower, 5, 4, "#fababaFF");
  const prefix = [{ raster: lower, opacity: 1, table: lookup }];
  assert.ok(actual.cacheOpaqueBase(prefix));
  const rows = t.mock.method(actual, "recompose");
  const verify = (expected: [number, number] | "full" | "none") => {
    for (const opacity of [0.42, 0.5, 1]) {
      for (const table of [lookup, Uint8Array.from({ length: 256 }, (_, c) => 255 - c)]) {
        const stack = [
          { raster: target, opacity, table },
          { raster: first, opacity: 0.77, table: lookup },
          { raster: second, opacity: 0.51 },
        ];
        rows.mock.resetCalls();
        actual.composeMiddle(stack, cache);
        reference.recompose([...prefix, ...stack]);
        assert.deepEqual(rendered(actual), rendered(reference));
        assert.equal(rows.mock.callCount(), expected === "none" ? 0 : 1);
        const bounds = rows.mock.calls[0]?.arguments[1];
        if (typeof expected === "string") assert.equal(bounds, undefined);
        else assert.deepEqual(bounds, { top: expected[0], bottom: expected[1], left: 0, right: width - 1 });
      }
    }
  };
  fill(target, "#14256780");
  verify("none");
  dot(first, 0, 0, "#6a89ad7f");
  dot(second, 0, 0, "#fe012380");
  dot(second, 10, 3, "#a25785fe");
  verify([0, 3]);
  dot(target, 0, 0, "#10ff997f");
  verify([0, 3]);
  dot(first, 0, 4, "#11223301");
  verify("full");
  first.clear();
  second.clear();
  dot(first, 10, 7, "#ff103780");
  second.copyFrom(first);
  verify([7, 7]);
  second.clear();
  second.hasContent = true;
  second.bytes.set([111, 222, 10, 127]);
  verify("full");
  second.clear();
  fill(second, "#33221180");
  verify("full");
});

test("D05 disjoint middle bands preserve layer order and opaque cover is invalidated on edits", (t) => {
  const width = 7,
    height = 12;
  const layer = () => new Raster(width, height, "#00000000");
  const lower = layer(),
    target = layer(),
    cover = layer();
  const actual = new Raster(width, height, "#2273a8ff");
  const reference = new Raster(width, height, "#2273a8ff");
  const cache = new UniformBlend();
  const table = Uint8Array.from({ length: 256 }, (_, v) => 255 - v);
  const layerId = LayerId.parse(crypto.randomUUID());
  const point = { x: 1, y: 1, pressure: 1 };
  const fill = (raster: Raster, color: string) => raster.fill({ color, at: point, tolerance: 0, layerId });
  const band = (start: number, end: number, color: string) => {
    const raster = layer();
    raster.draw(
      { tool: "pen", sizePx: 1, color },
      { ...point, y: start / (height - 1) },
      { ...point, y: end / (height - 1) },
      new Uint8Array(width * height),
    );
    raster.consumeDirtyBounds();
    return { raster, opacity: 0.73, table };
  };
  fill(lower, "#662234ff");
  fill(target, "#12345680");
  const prefix = [{ raster: lower, opacity: 1, table }];
  assert.ok(actual.cacheOpaqueBase(prefix));
  const original = actual.bytes.slice();
  const rows = t.mock.method(actual, "recompose");
  const draw = (
    above: { raster: Raster; opacity: number; table?: Uint8Array }[],
    expected: ([number, number] | undefined)[],
  ) => {
    const stack = [{ raster: target, opacity: 0.42, table }, ...above];
    rows.mock.resetCalls();
    actual.composeMiddle(stack, cache);
    reference.recompose([...prefix, ...stack]);
    assert.deepEqual(rendered(actual), rendered(reference));
    assert.deepEqual(actual.bytes, original);
    assert.deepEqual(
      rows.mock.calls.map(({ arguments: [, b] }) => b && [b.top, b.bottom]),
      expected,
    );
  };
  const scattered = [
    band(11, 11, "#705533fe"),
    band(2, 3, "#3217897f"),
    band(0, 0, "#abcd12ff"),
    band(1, 2, "#75663480"),
    band(3, 3, "#00000001"),
  ];
  draw(scattered, [
    [0, 3],
    [11, 11],
  ]);
  draw(
    [...scattered, band(7, 7, "#1002997f")],
    [
      [0, 3],
      [7, 7],
      [11, 11],
    ],
  );
  draw([...scattered, band(7, 8, "#1002997f")], [undefined]);
  fill(cover, "#11aabcff");
  const top = { raster: cover, opacity: 1 };
  draw([...scattered, top], []);
  draw([...scattered, { ...top, opacity: 0.99 }], [undefined]);
  draw([...scattered, { ...top, table }], []);
  draw([top, band(5, 5, "#aae13080")], [[5, 5]]);
  draw(
    [{ ...top, table }, ...scattered],
    [
      [0, 3],
      [11, 11],
    ],
  );
  draw(
    [...scattered, { ...top, opacity: 0 }],
    [
      [0, 3],
      [11, 11],
    ],
  );
  cover.draw({ tool: "eraser", sizePx: 1, color: "#000000ff" }, point, point, new Uint8Array(width * height));
  draw([...scattered, top], [undefined]);
  draw(scattered, [
    [0, 3],
    [11, 11],
  ]);
});

test("D05 filtered cover with a layer above matches full replay after opacity, history, pen and erasing", (t) => {
  const [base, target, cover, top] = Array.from({ length: 4 }, () => LayerId.parse(crypto.randomUUID()));
  assert.ok(base && target && cover && top);
  const initial = DrawingDocument.parse({
    drawingId: crypto.randomUUID(),
    formatVersion: 1,
    engineVersion: "0.1.0",
    revision: 0,
    width: 3,
    height: 6,
    background: "#456281ff",
    committedFilters: [],
    orderedLayers: [base, target, cover, top].map((id, i) => ({
      id,
      name: String(i),
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
    })),
  });
  const engine = createPenDocument(initial);
  const ops: DrawingOperation[] = [];
  engine.onCommittedOperation((op) => ops.push(op));
  const operation = (kind: string, payload: unknown) =>
    DrawingOperation.parse({
      drawingId: initial.drawingId,
      formatVersion: 1,
      opId: crypto.randomUUID(),
      baseRevision: ops.length,
      kind,
      payload,
    });
  const apply = (kind: string, payload: unknown) =>
    assert.ok(engine.applyOperation(operation(kind, payload)).ok);
  const point = { x: 1, y: 1, pressure: 1 };
  for (const [layerId, color] of [
    [base, "#efa512ff"],
    [target, "#123ace80"],
    [cover, "#426735ff"],
  ] as const)
    apply("fill", { layerId, at: point, color, tolerance: 0 });
  apply("filterApply", { target: cover, preset: "invert", intensity: 0.73 });
  const mark = (layerId: LayerId, tool: "pen" | "eraser") => {
    assert.ok(engine.setTool({ layerId, tool, sizePx: 1, color: "#ed3aff80" }).ok);
    for (const kind of ["down", "up"] as const) assert.ok(engine.input({ kind, pointerId: 1, point }).ok);
  };
  mark(top, "pen");
  const pixels = (copy: typeof engine) =>
    Array.from({ length: 18 }, (_, i) => copy.sampleColor({ x: (i % 3) / 2, y: Math.floor(i / 3) / 5 }));
  const compare = (hidden: boolean, pruned = hidden) => {
    const before = pixels(engine);
    const payload = { target, preset: "invert" as const, intensity: 1 };
    assert.ok(engine.previewFilter(payload).ok);
    const compose = t.mock.method(Raster.prototype, "recompose");
    const preview = pixels(engine);
    compose.mock.restore();
    // A valid opaque fill skips the target. An edit must restore all three layers.
    assert.equal(compose.mock.calls[0]?.arguments[0].length, pruned ? 2 : 3);
    if (hidden) assert.deepEqual(preview, before);
    else assert.notDeepEqual(preview, before);
    engine.cancelFilterPreview();
    assert.deepEqual(pixels(engine), before);
    const disable = t.mock.method(Raster.prototype, "cacheOpaqueBase", () => false);
    try {
      const viewer = createPenDocument(initial);
      for (const op of ops)
        assert.ok(viewer.replay({ operation: op, resultingRevision: op.baseRevision + 1 }).ok);
      assert.deepEqual(pixels(viewer), before);
      assert.ok(viewer.applyOperation(operation("filterApply", payload)).ok);
      assert.deepEqual(pixels(viewer), preview);
    } finally {
      disable.mock.restore();
    }
  };
  compare(true);
  apply("layerOpacity", { layerId: cover, opacity: 0.51 });
  compare(false);
  assert.ok(engine.undo().ok);
  compare(true);
  assert.ok(engine.redo().ok);
  compare(false);
  assert.ok(engine.undo().ok);
  // Pen over an opaque pixel leaves it opaque but invalidates the fill proof.
  mark(cover, "pen");
  compare(true, false);
  assert.ok(engine.undo().ok);
  compare(true);
  assert.ok(engine.redo().ok);
  compare(true, false);
  assert.ok(engine.undo().ok);
  mark(cover, "eraser");
  compare(false);
  assert.ok(engine.undo().ok);
  compare(true);
  assert.ok(engine.redo().ok);
  compare(false);
});
