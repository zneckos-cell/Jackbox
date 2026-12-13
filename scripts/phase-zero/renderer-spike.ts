// Synchronous microbenchmark only. No UI, animation loop, network or real player input.
function canvasProbe(layerCount: number) {
  const width = 1920;
  const height = 1080;
  const tile = 64;
  function surface() {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw Error("canvasUnavailable");
    return context;
  }

  const layers = Array.from({ length: layerCount }, surface);
  const composite = surface();
  function pixels() {
    composite.clearRect(0, 0, width, height);
    for (const layer of layers) composite.drawImage(layer.canvas, 0, 0);
    return composite.getImageData(0, 0, width, height).data;
  }

  const times: number[] = [];
  const history = Array.from({ length: 100 }, (_, i) => {
    const ctx = layers[i % layerCount];
    if (!ctx) throw Error("missingLayer");
    const x = (i * 197) % (width - tile);
    const y = (i * 83) % (height - tile);
    const start = performance.now();
    const before = ctx.getImageData(x, y, tile, tile);
    ctx.strokeStyle = "#3928a6";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 6);
    ctx.lineTo(x + 54, y + 49);
    ctx.stroke();
    const after = ctx.getImageData(x, y, tile, tile);
    times.push(performance.now() - start);
    return { ctx, x, y, before, after };
  });
  const expected = pixels();
  if (!expected.some((value) => value !== 0)) throw Error("emptyStroke");
  for (const h of history.toReversed()) h.ctx.putImageData(h.before, h.x, h.y);
  if (pixels().some((value) => value !== 0)) throw Error("undoMismatch");
  for (const h of history) h.ctx.putImageData(h.after, h.x, h.y);
  if (!pixels().every((value, i) => value === expected[i])) throw Error("redoMismatch");
  const historyBytes = history.reduce((n, h) => n + h.before.data.byteLength + h.after.data.byteLength, 0);
  for (const ctx of [...layers, composite]) ctx.canvas.width = 0;
  times.sort((a, b) => a - b);
  return { layerCount, historyBytes, steps: history.length, p50Ms: times[49], p95Ms: times[94] };
}

const resultNode = document.querySelector("#result");
if (resultNode) {
  try {
    resultNode.textContent = JSON.stringify({ ok: true, runs: [1, 5, 20].map(canvasProbe) });
  } catch (error) {
    resultNode.textContent = JSON.stringify({ ok: false, error: String(error) });
  }
}
