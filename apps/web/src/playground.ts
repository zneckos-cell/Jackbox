import { createPenDocument, bindPenCanvas } from "@jackbox/drawing-engine";
import { loadPenJournal, savePenJournal } from "@jackbox/drawing-engine/journal";
import { bindEditorMode } from "@jackbox/drawing-ui/mode";
import { bindEditorShortcuts, type ShortcutTool } from "@jackbox/drawing-ui/shortcuts";
import { bindEditorHistory } from "@jackbox/drawing-ui/history";
import { bindEditorTools } from "@jackbox/drawing-ui/tools";
import { bindEditorViewport } from "@jackbox/drawing-ui/viewport";
import { bindReadonlyCanvas } from "@jackbox/drawing-ui/readonly";
import { bindEditorColor } from "@jackbox/drawing-ui/color";
import { bindEditorToolSettings } from "@jackbox/drawing-ui/tool-settings";
import { bindEditorToolActions } from "@jackbox/drawing-ui/tool-actions";
import { renderLayerPanel } from "@jackbox/drawing-ui/layer-panel";
import {
  DrawingId,
  LayerId,
  OperationId,
  DrawingOperation,
  DRAWING_ENGINE_VERSION,
  type DrawingDocument,
} from "@jackbox/types/drawing";
import type { Locale } from "@jackbox/types";
import { drawingMessages, drawingPalette, drawingTools } from "../../../modules/localization/index.ts";

function element<T extends HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) throw Error(selector);
  return node;
}

let locale: Locale = document.documentElement.lang === "en" ? "en" : "sv";
const canvas = element<HTMLCanvasElement>("canvas");
const color = element<HTMLInputElement>("#color");
const size = element<HTMLInputElement>("#size");
const output = element<HTMLOutputElement>('output[for="size"]');
const filled = element<HTMLInputElement>("#filled");
const tolerance = element<HTMLInputElement>("#tolerance");
const toleranceOutput = element<HTMLOutputElement>('output[for="tolerance"]');
const caption = element<HTMLInputElement>("#caption");
const textSize = element<HTMLInputElement>("#textSize");
const textError = element("#textError");
const hint = element("#toolHint");
const undo = element<HTMLButtonElement>("#undo");
const redo = element<HTMLButtonElement>("#redo");
const exportPng = element<HTMLButtonElement>("#exportPng");
const exportPngStatus = element("#exportPngStatus");
const language = element<HTMLButtonElement>("#language");
// One local scratchpad per browser origin. Never share keys with a game room.
const scope = "web-playground";
const drawingId = DrawingId.parse("e990b8a8-88e6-40a0-81d0-c11a4d214123");
type Draft = {
  initial: DrawingDocument;
  engine: ReturnType<typeof createPenDocument>;
  operations: DrawingOperation[];
};
function newDocument(): Draft {
  const initial: DrawingDocument = {
    drawingId,
    width: 1920,
    height: 1080,
    formatVersion: 1,
    engineVersion: DRAWING_ENGINE_VERSION,
    revision: 0,
    background: "#ffffffff",
    orderedLayers: [
      {
        id: LayerId.parse(crypto.randomUUID()),
        name: drawingMessages.en.layerName.replace("{index}", "1"),
        visible: true,
        opacity: 1,
        locked: false,
        blendMode: "normal",
      },
    ],
    committedFilters: [],
  };
  return { initial, engine: createPenDocument(initial), operations: [] };
}

function mount({ initial, engine, operations }: Draft, canSave: boolean) {
  const tool = element<HTMLSelectElement>("#tool");
  const clear = element<HTMLButtonElement>("#clear");
  const clearDialog = element<HTMLDialogElement>("#clearDialog");
  const readonlyDialog = element<HTMLDialogElement>("#readonlyDialog");
  const readonlyCanvas = document.createElement("canvas");
  readonlyCanvas.id = "readonlyCanvas";
  readonlyCanvas.setAttribute("role", "img");
  readonlyCanvas.setAttribute("aria-label", drawingMessages[locale].readonlySurface);
  let readonlyView: ReturnType<typeof bindReadonlyCanvas> | undefined;
  const modeSwitch = element<HTMLButtonElement>("#modeSwitch");
  const modeStatus = element("#modeStatus");
  const layerPanel = element<HTMLFieldSetElement>("#layerPanel");
  const filterPanel = element<HTMLFieldSetElement>("#filterPanel");
  const filterPreset = element<HTMLSelectElement>("#filterPreset");
  function modeLabels() {
    const t = drawingMessages[locale];
    return {
      switchToSimple: t.modeSimple,
      switchToAdvanced: t.modeAdvanced,
      simpleActive: t.modeSimpleActive,
      advancedActive: t.modeAdvancedActive,
    };
  }
  const editorMode = bindEditorMode({
    button: modeSwitch,
    status: modeStatus,
    advancedPanels: [layerPanel, filterPanel],
    labels: modeLabels(),
  });
  const zoom = element<HTMLInputElement>("#zoom");
  const zoomOutput = element<HTMLOutputElement>('output[for="zoom"]');
  const notice = element("#notice");
  type Status = "notice" | "restored" | "saving" | "saved" | "saveError" | "loadError";
  let currentStatus: Status = "notice";
  function status(value: Status) {
    currentStatus = value;
    notice.dataset.state = value;
    notice.dataset.revision = String(engine.getDocumentMeta().revision);
    notice.textContent = drawingMessages[locale][value];
  }
  status(canSave ? (operations.length ? "restored" : "notice") : "loadError");
  let running = false;
  let dirty = false;
  async function save() {
    dirty = false;
    try {
      const result = await savePenJournal(scope, initial, operations);
      if (!dirty && result.revision === operations.length && !result.discarded) status("saved");
    } catch {
      status("saveError");
    } finally {
      running = false;
      if (dirty) queueSave();
    }
  }
  function queueSave() {
    if (!canSave) return;
    status("saving");
    dirty = true;
    if (running) return;
    running = true;
    window.setTimeout(save, 0);
  }
  let applied = 0,
    reverted = 0;
  function track(op: DrawingOperation) {
    if (
      op.kind === "clear" ||
      op.kind === "text" ||
      op.kind === "shape" ||
      op.kind === "fill" ||
      op.kind === "filterApply" ||
      op.kind === "layerCreate" ||
      op.kind === "layerVisibility" ||
      op.kind === "layerLock" ||
      op.kind === "layerOpacity" ||
      op.kind === "layerReorder" ||
      op.kind === "layerRename" ||
      (op.kind === "stroke" && op.payload.last)
    ) {
      applied++;
      reverted = 0;
    }
    if (op.kind === "undo") {
      applied--;
      reverted++;
    }
    if (op.kind === "redo") {
      applied++;
      reverted--;
    }
  }
  for (const op of operations) track(op);
  if (!engine.getDocumentMeta().orderedLayers[0]) throw Error("missingLayer");
  clear.disabled = applied === 0;
  const view = bindPenCanvas(canvas, engine);
  const history = bindEditorHistory({
    undoButton: undo,
    redoButton: redo,
    undo: () => {
      if (engine.undo().ok) view.refresh();
    },
    redo: () => {
      if (engine.redo().ok) view.refresh();
    },
    canUndo: applied > 0,
    canRedo: reverted > 0,
  });
  const colorControls = bindEditorColor({
    color,
    hex: element("#colorHex"),
    alpha: element("#colorAlpha"),
    alphaOutput: element('output[for="colorAlpha"]'),
    palette: element("#palette"),
    onChange: () => updateTool(),
  });
  const toolSettings = bindEditorToolSettings({
    size,
    sizeOutput: output,
    tolerance,
    toleranceOutput,
    filled,
    textSize,
    textSizeOutput: element('output[for="textSize"]'),
    onChange: () => updateTool(),
  });
  element("#workspace").hidden = false;
  element("#unavailable").hidden = true;
  view.refresh();
  language.disabled = false;

  type FilterMessage = "ready" | "previewing" | "cancelled" | "applied" | "locked" | "hidden" | "stale" | "failed";
  let filterPreviewTarget: string | undefined;
  let filterPreviewRevision: number | undefined;
  let filterMessage: FilterMessage = "ready";

  function resetFilterPreview(message: FilterMessage, cancelEngine = true, refresh = true) {
    const hadPreview = filterPreviewTarget !== undefined;
    if (cancelEngine) engine.cancelFilterPreview();
    filterPreviewTarget = undefined;
    filterPreviewRevision = undefined;
    filterMessage = message;
    if (hadPreview && refresh) view.refresh();
  }

  function renderFilterControls() {
    const meta = engine.getDocumentMeta();
    const activeId = engine.getActiveLayer();
    const activeIndex = meta.orderedLayers.findIndex((layer) => layer.id === activeId);
    const activeLayer = meta.orderedLayers[activeIndex];
    const layerName = activeLayer ? displayLayerName(activeLayer.name) : "";
    const layerIsAvailable = Boolean(activeLayer && !activeLayer.locked && activeLayer.visible);
    if (
      filterPreviewTarget !== undefined &&
      (!layerIsAvailable || filterPreviewTarget !== activeId || filterPreviewRevision !== meta.revision)
    )
      resetFilterPreview("stale");

    const previewActive = filterPreviewTarget !== undefined;
    const intensity = element<HTMLInputElement>("#filterIntensity");
    const preview = element<HTMLButtonElement>("#filterPreview");
    const original = element<HTMLButtonElement>("#filterOriginal");
    const apply = element<HTMLButtonElement>("#filterApply");
    intensity.disabled = !layerIsAvailable;
    preview.disabled = !layerIsAvailable;
    original.disabled = !previewActive;
    apply.disabled = !previewActive;

    let message: FilterMessage;
    if (!activeLayer?.locked && activeLayer && !activeLayer.visible) message = "hidden";
    else if (!activeLayer || activeLayer.locked) message = "locked";
    else if (previewActive) message = "previewing";
    else if (filterMessage === "cancelled" || filterMessage === "stale" || filterMessage === "failed")
      message = filterMessage;
    else if (
      meta.committedFilters.some(
        (filter) => filter.target === activeId && filter.preset === (filterPreset.value === "grayscale" ? "grayscale" : "invert"),
      )
    )
      message = "applied";
    else message = "ready";

    const t = drawingMessages[locale];
    const statusKeys: Record<FilterMessage, "filterReady" | "filterPreviewing" | "filterCancelled" | "filterAppliedInvert" | "filterAppliedGrayscale" | "filterLocked" | "filterHidden" | "filterStale" | "filterFailed"> = {
      ready: "filterReady",
      previewing: "filterPreviewing",
      cancelled: "filterCancelled",
      applied: filterPreset.value === "grayscale" ? "filterAppliedGrayscale" : "filterAppliedInvert",
      locked: "filterLocked",
      hidden: "filterHidden",
      stale: "filterStale",
      failed: "filterFailed",
    };
    const statusText = t[statusKeys[message]];
    const presetText = filterPreset.value === "grayscale" ? t.filterGrayscaleName : t.filterInvertName;
    element("#filterStatus").textContent = statusText.replace("{name}", layerName).replace("{filter}", presetText);
  }

  function previewFilter() {
    const meta = engine.getDocumentMeta();
    const target = engine.getActiveLayer();
    const layer = meta.orderedLayers.find((entry) => entry.id === target);
    if (!layer || layer.locked || !layer.visible) {
      filterMessage = layer?.locked ? "locked" : "hidden";
      renderFilterControls();
      return;
    }
    if (
      filterPreviewTarget !== undefined &&
      (filterPreviewTarget !== target || filterPreviewRevision !== meta.revision)
    )
      resetFilterPreview("stale");
    const result = engine.previewFilter({
      target,
      preset: filterPreset.value === "grayscale" ? "grayscale" : "invert",
      intensity: element<HTMLInputElement>("#filterIntensity").valueAsNumber / 100,
    });
    if (!result.ok) {
      resetFilterPreview("failed");
      renderFilterControls();
      return;
    }
    filterPreviewTarget = target;
    filterPreviewRevision = meta.revision;
    filterMessage = "previewing";
    view.refresh();
    renderFilterControls();
  }

  function commitFilterPreview() {
    const meta = engine.getDocumentMeta();
    const activeId = engine.getActiveLayer();
    const layer = meta.orderedLayers.find((entry) => entry.id === activeId);
    if (
      filterPreviewTarget === undefined ||
      filterPreviewTarget !== activeId ||
      filterPreviewRevision !== meta.revision ||
      !layer ||
      layer.locked ||
      !layer.visible
    ) {
      resetFilterPreview("stale");
      renderFilterControls();
      return;
    }
    const result = engine.commitFilter();
    if (!result.ok) resetFilterPreview("failed");
    else view.refresh();
    renderFilterControls();
    element<HTMLButtonElement>("#filterPreview").focus();
  }

  const filterIntensity = element<HTMLInputElement>("#filterIntensity");
  const filterIntensityOutput = element<HTMLOutputElement>("#filterIntensityOutput");
  filterIntensity.oninput = () => {
    filterIntensityOutput.value = `${filterIntensity.value}%`;
    filterIntensityOutput.textContent = filterIntensityOutput.value;
    if (filterPreviewTarget !== undefined) previewFilter();
  };
  filterPreset.onchange = () => {
    if (filterPreviewTarget !== undefined) resetFilterPreview("cancelled");
    renderFilterControls();
  };
  element<HTMLButtonElement>("#filterPreview").onclick = previewFilter;
  element<HTMLButtonElement>("#filterOriginal").onclick = () => {
    resetFilterPreview("cancelled");
    renderFilterControls();
    element<HTMLButtonElement>("#filterPreview").focus();
  };
  element<HTMLButtonElement>("#filterApply").onclick = commitFilterPreview;
  renderFilterControls();

  language.onclick = () => {
    locale = locale === "sv" ? "en" : "sv";
    document.documentElement.lang = locale;
    const t = drawingMessages[locale];
    document.title = t.title;
    element("h1").textContent = t.title;
    const back = element<HTMLAnchorElement>("#back");
    back.href = locale === "sv" ? "/" : "/?lang=en";
    back.textContent = t.back;
    language.textContent = t.language;
    language.lang = locale === "sv" ? "en" : "sv";
    undo.textContent = t.undo;
    redo.textContent = t.redo;
    exportPng.textContent = t.exportPng;
    exportPngStatus.textContent = "";
    element("#openReadonly").textContent = t.readonlyOpen;
    element("#readonlyTitle").textContent = t.readonlyTitle;
    readonlyCanvas.setAttribute("aria-label", t.readonlySurface);
    element("#closeReadonly").textContent = t.readonlyClose;
    for (const key of ["clear", "clearQuestion", "clearHint", "cancel", "confirmClear"] as const)
      element(`#${key}`).textContent = t[key];
    element("#textLabel").textContent = t.textLabel;
    element("#textSizeLabel").textContent = t.textSize;
    textError.textContent = t.textError;
    element("#colorLabel").textContent = t.color;
    for (const [id, key] of [
      ["paletteLabel", "paletteLabel"], ["paletteCustom", "paletteCustom"],
      ["colorDetailsLabel", "colorDetails"], ["colorHexLabel", "colorHex"],
      ["colorAlphaLabel", "colorAlpha"], ["colorHexHint", "colorHexHint"],
    ] as const) element(`#${id}`).textContent = t[key];
    for (const { key } of drawingPalette) element(`#${key}`).textContent = t[key];
    element("#sizeLabel").textContent = t.width;
    element("#toolLabel").textContent = t.tool;
    element("#filledLabel").textContent = t.filled;
    element("#toleranceLabel").textContent = t.tolerance;
    updateHint();
    for (const key of drawingTools) element(`#${key}`).textContent = t[key];
    notice.textContent = t[currentStatus];
    canvas.setAttribute("aria-label", t.surface);
    const controls = element<HTMLElement>("#viewControls");
    controls.setAttribute("aria-label", t.viewControls);
    element("#zoomLabel").textContent = t.zoom;
    zoom.setAttribute("aria-label", t.zoom);
    for (const key of ["zoomOut", "zoomIn", "panUp", "panLeft", "panRight", "panDown"] as const) {
      const button = element<HTMLButtonElement>(`#${key}`);
      button.setAttribute("aria-label", t[key]);
      button.title = t[key];
    }
    element("#centerView").textContent = t.centerView;
    element("#layersLegend").textContent = t.layers;
    element<HTMLButtonElement>("#addLayer").textContent = t.addLayer;
    element("#layerLimitHint").textContent = t.layerLimit;
    element("#filterLegend").textContent = t.filterPanel;
    element("#filterPresetLabel").textContent = t.filterPreset;
    element("#filterInvertOption").textContent = t.filterInvert;
    element("#filterGrayscaleOption").textContent = t.filterGrayscale;
    element("#filterIntensityLabel").textContent = t.filterIntensity;
    element("#filterHint").textContent = t.filterHint;
    element<HTMLButtonElement>("#filterPreview").textContent = t.filterPreview;
    element<HTMLButtonElement>("#filterOriginal").textContent = t.filterOriginal;
    element<HTMLButtonElement>("#filterApply").textContent = t.filterApply;
    filterIntensityOutput.value = `${filterIntensity.value}%`;
    filterIntensityOutput.textContent = filterIntensityOutput.value;
    editorMode.setLabels(modeLabels());
    renderLayerControls();
  };

  const viewportControls = bindEditorViewport({
    viewport: view,
    zoom,
    output: zoomOutput,
    zoomIn: element("#zoomIn"),
    zoomOut: element("#zoomOut"),
    panUp: element("#panUp"),
    panDown: element("#panDown"),
    panLeft: element("#panLeft"),
    panRight: element("#panRight"),
    reset: element("#centerView"),
  });

  function updateHint() {
    const t = drawingMessages[locale];
    const selected = tool.value;
    const text =
      selected === "rectangle" ||
      selected === "ellipse" ||
      selected === "fill" ||
      selected === "line" ||
      selected === "picker" ||
      selected === "text"
        ? t[`${selected}Hint`]
        : "";
    hint.hidden = !text;
    hint.textContent = text;
  }
  let previousTool: ShortcutTool = "pen";
  function updateTool() {
    const selected = drawingTools.find((key) => key === tool.value) ?? "pen";
    const canFill = selected === "rectangle" || selected === "ellipse";
    element("#filledControl").hidden = !canFill;
    element("#toleranceControl").hidden = selected !== "fill";
    element("#widthControl").hidden = selected === "fill" || selected === "text" || selected === "picker";
    element("#textControl").hidden = selected !== "text";
    element("#textSizeControl").hidden = selected !== "text";
    colorControls.setDisabled(selected === "eraser");
    if (selected === "picker") return;
    previousTool = selected === "eraser" ? "pen" : selected;
    if (selected === "text") return;
    const common = { layerId: engine.getActiveLayer(), color: colorControls.getColor() };
    const { sizePx, tolerance: fillTolerance, filled: shapeFilled } = toolSettings.getSettings();
    if (selected === "fill") {
      engine.setTool({ tool: selected, ...common, tolerance: fillTolerance });
    } else if (selected === "line" || canFill) {
      engine.setTool({ tool: selected, ...common, sizePx, filled: canFill && shapeFilled });
    } else {
      engine.setTool({ tool: selected, ...common, sizePx });
    }
  }
  caption.oninput = () => {
    textError.hidden = true;
    caption.removeAttribute("aria-invalid");
  };
  const toolActions = bindEditorToolActions({
    canvas,
    getAction: () => tool.value === "text" || tool.value === "picker" ? tool.value : null,
    clientToDocument: (x, y) => view.clientToDocument(x, y),
    onPick(at) {
      colorControls.setColor(engine.sampleColor(at));
      toolControls.selectTool(previousTool);
    },
    onText(at) {
      const op = DrawingOperation.safeParse({
        formatVersion: 1,
        drawingId,
        opId: OperationId.parse(crypto.randomUUID()),
        baseRevision: engine.getDocumentMeta().revision,
        kind: "text",
        payload: {
          layerId: engine.getActiveLayer(),
          text: caption.value,
          color: colorControls.getColor(),
          sizePx: toolSettings.getSettings().textSizePx,
          font: "default",
          at,
        },
      });
      if (!op.success) {
        textError.hidden = false;
        caption.setAttribute("aria-invalid", "true");
        caption.focus();
        return false;
      }
      if (engine.applyOperation(op.data).ok) view.refresh();
      return true;
    },
  });
  const toolControls = bindEditorTools({
    select: tool,
    onChange() {
      textError.hidden = true;
      caption.removeAttribute("aria-invalid");
      updateTool();
      updateHint();
    },
  });
  updateTool();
  updateHint();

  function displayLayerName(name: string) {
    const generatedName = /^(?:Lager|Layer) ([1-9]\d*)$/.exec(name);
    return generatedName ? drawingMessages[locale].layerName.replace("{index}", generatedName[1] ?? "") : name;
  }

  function renderLayerControls(statusMessage?: string, focusLayerId?: string, focusControl?: string) {
    const t = drawingMessages[locale];
    renderLayerPanel({
      layers: engine.getDocumentMeta().orderedLayers,
      activeLayerId: engine.getActiveLayer(),
      labels: t,
      list: element("#layerList"),
      addLayer: element("#addLayer"),
      limitHint: element("#layerLimitHint"),
      status: element("#layerStatus"),
      displayName: displayLayerName,
      onSelect(id) {
        if (filterPreviewTarget !== undefined) resetFilterPreview("stale");
        if (engine.selectLayer(LayerId.parse(id)).ok) {
          updateTool();
          renderLayerControls();
        } else renderLayerControls(t.layerActionFailed);
      },
      onVisibility(id, visible) {
        const op = DrawingOperation.safeParse({
          formatVersion: initial.formatVersion,
          drawingId,
          opId: OperationId.parse(crypto.randomUUID()),
          baseRevision: engine.getDocumentMeta().revision,
          kind: "layerVisibility",
          payload: { layerId: id, visible },
        });
        if (op.success && engine.applyOperation(op.data).ok) {
          updateTool();
          view.refresh();
        } else renderLayerControls(t.layerActionFailed);
      },
      onAction: commitLayerOperation,
    }, statusMessage, focusLayerId, focusControl);
    renderFilterControls();
  }
  function commitLayerOperation(
    kind: "layerLock" | "layerOpacity" | "layerReorder" | "layerRename",
    payload: object,
    layerId: string,
    control: string,
    failureControl = control,
  ) {
    const op = DrawingOperation.safeParse({
      formatVersion: initial.formatVersion,
      drawingId,
      opId: OperationId.parse(crypto.randomUUID()),
      baseRevision: engine.getDocumentMeta().revision,
      kind,
      payload,
    });
    if (op.success && engine.applyOperation(op.data).ok) {
      updateTool();
      view.refresh();
      renderLayerControls(undefined, layerId, control);
    } else if (kind === "layerRename") {
      element("#layerStatus").textContent = drawingMessages[locale].layerActionFailed;
      [...element<HTMLUListElement>("#layerList").querySelectorAll<HTMLInputElement>('input[data-layer-control="rename"]')]
        .find((input) => input.dataset.layerId === layerId)
        ?.focus();
    } else renderLayerControls(drawingMessages[locale].layerActionFailed, layerId, failureControl);
  }

  element<HTMLButtonElement>("#addLayer").onclick = () => {
    const documentState = engine.getDocumentMeta();
    if (documentState.orderedLayers.length >= 20) {
      renderLayerControls(drawingMessages[locale].layerLimit);
      return;
    }
    const newLayerId = LayerId.parse(crypto.randomUUID());
    const op = DrawingOperation.safeParse({
      formatVersion: initial.formatVersion,
      drawingId,
      opId: OperationId.parse(crypto.randomUUID()),
      baseRevision: documentState.revision,
      kind: "layerCreate",
      payload: {
        id: newLayerId,
        name: drawingMessages[locale].layerName.replace("{index}", String(documentState.orderedLayers.length + 1)),
      },
    });
    if (op.success && engine.applyOperation(op.data).ok) {
      updateTool();
      view.refresh();
      renderLayerControls(undefined, String(newLayerId));
    } else renderLayerControls(drawingMessages[locale].layerActionFailed);
  };
  renderLayerControls();

  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0 || tool.value === "picker") return;
      if (filterPreviewTarget !== undefined) {
        resetFilterPreview("stale");
        renderFilterControls();
      }
    },
    { capture: true },
  );

  // An active stroke locks the engine's tool. Retry any concurrent control change after release.
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, updateTool);

  engine.onCommittedOperation((op) => {
    readonlyView?.refresh();
    operations.push(op);
    notice.dataset.revision = String(engine.getDocumentMeta().revision);
    if (op.kind === "filterApply") resetFilterPreview("applied", false, false);
    else if (filterPreviewTarget !== undefined) resetFilterPreview("stale", false, false);
    else if (op.kind === "undo" || op.kind === "redo") filterMessage = "ready";
    if (op.kind === "stroke" && !op.payload.last) return;
    track(op);
    queueSave();
    history.setAvailability({ canUndo: applied > 0, canRedo: reverted > 0 });
    clear.disabled = applied === 0;
    if (
      op.kind === "layerCreate" ||
      op.kind === "layerVisibility" ||
      op.kind === "layerLock" ||
      op.kind === "layerOpacity" ||
      op.kind === "layerReorder" ||
      op.kind === "layerRename" ||
      op.kind === "undo" ||
      op.kind === "redo"
    ) {
      updateTool();
      renderLayerControls();
    }
    renderFilterControls();
  });
  clear.onclick = () => clearDialog.showModal();
  element<HTMLButtonElement>("#openReadonly").onclick = () => {
    element("#readonlyContent").append(readonlyCanvas);
    readonlyView = bindReadonlyCanvas(readonlyCanvas, engine);
    readonlyDialog.showModal();
  };
  element<HTMLButtonElement>("#closeReadonly").onclick = () => readonlyDialog.close();
  readonlyDialog.addEventListener("close", () => {
    readonlyView?.destroy();
    readonlyView = undefined;
    readonlyCanvas.remove();
  });
  element("#cancel").onclick = () => clearDialog.close();
  element("#confirmClear").onclick = () => {
    clearDialog.close();
    if (engine.clear().ok) view.refresh();
  };
  exportPng.onclick = async () => {
    exportPng.disabled = true;
    exportPngStatus.textContent = "";
    try {
      const result = await engine.exportPNG();
      if (!result.ok) throw Error("pngExportFailed");
      const blob = new Blob([Uint8Array.from(result.value).buffer], { type: "image/png" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `drawing-${drawingId}.png`;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      exportPngStatus.textContent = drawingMessages[locale].exportPngDone;
    } catch {
      exportPngStatus.textContent = drawingMessages[locale].exportPngFailed;
    } finally {
      exportPng.disabled = false;
    }
  };
  const shortcuts = bindEditorShortcuts({
    target: window,
    shouldIgnore: () => clearDialog.open || readonlyDialog.open,
    selectTool: (selected) => { toolControls.selectTool(selected); },
    undo: () => undo.click(),
    redo: () => redo.click(),
  });
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      shortcuts.destroy();
      history.destroy();
      editorMode.destroy();
      toolControls.destroy();
      viewportControls.destroy();
      readonlyView?.destroy();
      colorControls.destroy();
      toolSettings.destroy();
      toolActions.destroy();
      view.dispose();
    }
  });
}
let draft: Draft | null = null;
let canSave = true;
try {
  draft = await loadPenJournal(scope, drawingId);
} catch {
  // Protect unreadable data. Let the user keep drawing in memory.
  canSave = false;
}
mount(draft ?? newDocument(), canSave);
