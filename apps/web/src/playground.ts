import { bindEditorSelection } from "@jackbox/drawing-ui/selection";
import { createStudioDocument, bindStudioEditor, encodeStudioProject, restoreStudioProject, forkStudioProject, createStudioProjectStore, type StudioProjectInfo } from "@jackbox/drawing-studio";
import { createPenDocument, bindPenCanvas, supportsText } from "@jackbox/drawing-engine";
import { adoptPenJournalCheckpoint, loadPenJournal, savePenJournal, savePenJournalCheckpoint, MAX_JOURNAL_OPERATIONS, type JournalBudgetState } from "@jackbox/drawing-engine/journal";
import { bindEditorShortcuts, paintShortcutTitle } from "@jackbox/drawing-ui/shortcuts";
import { bindEditorSession } from "@jackbox/drawing-ui/session";
import { bindCanvasPan } from "@jackbox/drawing-ui/canvas-pan";
import { bindTouchViewport } from "@jackbox/drawing-ui/touch-viewport";
import { bindBrushCursor } from "@jackbox/drawing-ui/brush-cursor";
import type { EditorDocumentHistory } from "@jackbox/drawing-ui/document";
import { bindReadonlyCanvas } from "@jackbox/drawing-ui/readonly";
import { bindTextDraft } from "@jackbox/drawing-ui/text-draft";
import { bindLayerTransformControls, defaultLayerTransform } from "@jackbox/drawing-ui/layer-transform-controls";
import { bindLayerMergeControls } from "@jackbox/drawing-ui/layer-merge-controls";
import { bindFilterTarget, filterTargetAvailability } from "@jackbox/drawing-ui/filter-target";
import type { EditorControlState } from "@jackbox/drawing-ui/controls";
import type { EditorActionPoint } from "@jackbox/drawing-ui/tool-actions";
import { renderLayerPanel, type LayerPanelAction } from "@jackbox/drawing-ui/layer-panel";
import { bindFilterPanel } from "@jackbox/drawing-ui/filter-panel";
import { createFilterSession, type FilterSessionMessage } from "@jackbox/drawing-ui/filter-session";
import { bindFilterRemoval } from "@jackbox/drawing-ui/filter-removal";
import { bindPanelPreferences, setPanelVisibility, type PanelVisibility } from "@jackbox/drawing-ui/panel-preferences";
import { bindPanelOrder } from "@jackbox/drawing-ui/panel-order";
import { bindPanelSize, type PanelSize } from "@jackbox/drawing-ui/panel-size";
import { applyPanelLayout } from "@jackbox/drawing-ui/panel-layout";
import { bindEditableLayer } from "@jackbox/drawing-ui/editable-layer";
import { bindExternalInputGuard } from "@jackbox/drawing-ui/external-input-guard";
import {
  DrawingId,
  LayerId,
  OperationId,
  DrawingOperation,
  MAX_DRAWING_LAYERS,
  DRAWING_ENGINE_VERSION,
  type DrawingDocument,
} from "@jackbox/types/drawing";
import type { Locale } from "@jackbox/types";
import { drawingMessages, drawingPalette, drawingTools, studioMessages } from "../../../modules/localization/index.ts";
import { parseStudioSize } from "./studio-size.js";
import { bindStudioNavigation } from "./studio-navigation.js";
import { bindFullscreen, type FullscreenState } from "./fullscreen.js";
import { acquireStrokeOwner, type StrokeOwner } from "./stroke-owner.js";
import { connectGameEditor, createGameHistory } from "./local-game-drawing.js";

function element<T extends HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) throw Error(selector);
  return node;
}

let locale: Locale = document.documentElement.lang === "en" ? "en" : "sv";
let canvas = element<HTMLCanvasElement>("canvas");
let color = element<HTMLInputElement>("#color");
let size = element<HTMLInputElement>("#size");
let output = element<HTMLOutputElement>('output[for="size"]');
let filled = element<HTMLInputElement>("#filled");
let tolerance = element<HTMLInputElement>("#tolerance");
let toleranceOutput = element<HTMLOutputElement>('output[for="tolerance"]');
let caption = element<HTMLInputElement>("#caption");
let textSize = element<HTMLInputElement>("#textSize");
let textError = element("#textError");
let hint = element("#toolHint");
let undo = element<HTMLButtonElement>("#undo");
let redo = element<HTMLButtonElement>("#redo");
let exportPng = element<HTMLButtonElement>("#exportPng");
let exportPngStatus = element("#exportPngStatus");
let language = element<HTMLButtonElement>("#language");

function rebindElements() {
  canvas = element("canvas");
  color = element("#color"); size = element("#size"); output = element('output[for="size"]');
  filled = element("#filled"); tolerance = element("#tolerance"); toleranceOutput = element('output[for="tolerance"]');
  caption = element("#caption"); textSize = element("#textSize"); textError = element("#textError");
  hint = element("#toolHint"); undo = element("#undo"); redo = element("#redo");
  exportPng = element("#exportPng"); exportPngStatus = element("#exportPngStatus"); language = element("#language");
}
// One local scratchpad per browser origin. Never share keys with a game room.
const scope = "web-playground";
const guestEditorModeKey = "jackbox:guest-editor-mode:v1";
let drawingId = DrawingId.parse("e990b8a8-88e6-40a0-81d0-c11a4d214123");
let strokeOwner: StrokeOwner | null = null;
type Draft = {
  initial: DrawingDocument;
  engine: ReturnType<typeof createPenDocument>;
  operations: DrawingOperation[];
  budget?: JournalBudgetState;
  projectInfo?: StudioProjectInfo;
};
const activeStudioKey = "jackbox:studio-active:v1";
const studioBar = {
  sv: { saveProject: "Spara", openProject: "Öppna", listProjects: "Projekt", settings: "Lagerinställningar", done: "Klar", help: "Hjälp med zoom och panorering" },
  en: { saveProject: "Save", openProject: "Open", listProjects: "Projects", settings: "Layer settings", done: "Done", help: "Zoom and pan help" },
};
function activeStudio(id?: string | null) {
  try {
    if (id === null) { sessionStorage.removeItem(activeStudioKey); return null; }
    if (id !== undefined) sessionStorage.setItem(activeStudioKey, id);
    return sessionStorage.getItem(activeStudioKey);
  } catch { return null; }
}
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

function mount({ initial, engine, operations, budget = "normal", projectInfo }: Draft, canSave: boolean, studio?: ReturnType<typeof createStudioDocument>, openStudio?: (draft: Draft) => void, game?: Awaited<ReturnType<typeof connectGameEditor>>) {
  const gameHistory = game ? createGameHistory() : undefined;
  let cleanupGame = () => {};
  let gameSavedThrough = operations.length;
  const canEditLayer = (id: string) => !game || game.writable.has(LayerId.parse(id));
  const panelLayers = () => engine.getDocumentMeta().orderedLayers.map((layer) =>
    canEditLayer(layer.id) ? layer : { ...layer, locked: true });
  const allLayersEditable = () => engine.getDocumentMeta().orderedLayers.every((layer) => canEditLayer(layer.id));
  const canClearLayer = () => {
    const active = engine.getActiveLayer();
    const layer = engine.getDocumentMeta().orderedLayers.find((entry) => entry.id === active);
    return Boolean(layer && canEditLayer(active) && layer.visible && !layer.locked);
  };
  const externalInputGuard = bindExternalInputGuard(document.documentElement);
  const textDraftInput = element<HTMLInputElement>("#textDraftInput");
  const textDraft = bindTextDraft({
    dialog: element("#textDraftDialog"), form: element("#textDraftForm"), input: textDraftInput,
    cancel: element("#textDraftCancel"),
    validate(text) {
      const supported = supportsText(text);
      const valid = supported && makeTextOperation({ x: 0, y: 0, pressure: 1 }, text).success;
      textError.textContent = supported ? drawingMessages[locale].textError : drawingMessages[locale].textUnsupported;
      textError.hidden = valid;
      return valid;
    },
    onCommit({ point, text }) {
      const op = makeTextOperation(point, text);
      if (op.success && engine.applyOperation(op.data).ok) {
        caption.value = text;
        view.refresh();
      }
    },
  });
  textDraftInput.oninput = () => { textError.hidden = true; };
  const transformDialog = element<HTMLDialogElement>("#layerTransformDialog");
  const transformOpen = element<HTMLButtonElement>("#layerTransformOpen");
  let transformLayerId: string | undefined;
  const transformControls = bindLayerTransformControls({
    form: element("#layerTransformForm"), x: element("#transformCenterX"), y: element("#transformCenterY"),
    degrees: element("#transformDegrees"), scale: element("#transformScale"), cancel: element("#layerTransformCancel"),
    offsetX: element("#transformOffsetX"), offsetY: element("#transformOffsetY"),
    onConfirm(values) {
      if (!transformLayerId || !canEditLayer(transformLayerId)) return;
      const { center, degrees, scale, offset } = values;
      const success = commitLayerOperation("layerTransform", {
        layerId: transformLayerId, center: { ...center, pressure: 1 }, degrees, scale,
        ...(engine.getDocumentMeta().engineVersion === DRAWING_ENGINE_VERSION && offset ? { translation: offset } : {}),
      }, transformLayerId, "select");
      if (success) closeTransform();
    },
    onCancel: closeTransform,
  });
  function closeTransform() {
    transformLayerId = undefined;
    if (transformDialog.open) transformDialog.close();
    transformOpen.focus();
  }
  transformDialog.addEventListener("cancel", (event) => { event.preventDefault(); closeTransform(); });
  transformOpen.onclick = () => {
    const meta = engine.getDocumentMeta();
    const layer = meta.orderedLayers.find((entry) => entry.id === engine.getActiveLayer());
    if ((meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION) || !layer || layer.locked || !layer.visible) return;
    if (filterSession.getTarget() !== undefined) resetFilterPreview("stale");
    transformLayerId = layer.id;
    element("#transformOffsetControls").hidden = meta.engineVersion !== DRAWING_ENGINE_VERSION;
    transformControls.setValues(defaultLayerTransform);
    transformDialog.showModal();
  };
  const mergeControls = bindLayerMergeControls({
    button: element("#layerMergeOpen"), dialog: element("#layerMergeDialog"),
    confirm: element("#layerMergeConfirm"), cancel: element("#layerMergeCancel"),
    getState() {
      const meta = engine.getDocumentMeta();
      return { supported: meta.engineVersion === "0.12.0" || meta.engineVersion === "0.13.0" || meta.engineVersion === "0.14.0" || meta.engineVersion === "0.15.0" || meta.engineVersion === DRAWING_ENGINE_VERSION, layers: meta.orderedLayers,
        filters: meta.committedFilters, activeId: engine.getActiveLayer() };
    },
    onMerge({ source, destination }) {
      if (canEditLayer(source) && canEditLayer(destination))
        commitLayerOperation("layerMerge", { layerId: source, into: destination }, destination, "select");
    },
  });
  const navigation = bindStudioNavigation(window);
  let projectRevision = initial.revision + operations.length;
  let scheduleProjectSave = () => {};
  let stopProjectSave = () => {};
  let flushProjectSave = async () => true;
  const studioLayout = Boolean(studio || document.body.dataset.studioLayout === "true");
  const colorDialog = studioLayout ? element<HTMLDialogElement>("#colorDialog") : undefined;
  if (colorDialog) {
    element("#workspace").append(colorDialog);
    element("#colorDetailsLabel").onclick = () => colorDialog.showModal();
    element("#colorDone").onclick = () => colorDialog.close();
  }
  function updateStudioBar() {
    element("#colorTitle").textContent = drawingMessages[locale].colorDetails;
    element("#colorDone").textContent = studioBar[locale].done;
    element("#viewHelp").setAttribute("aria-label", studioBar[locale].help);
    if (!studio) return;
    for (const id of ["saveProject", "openProject", "listProjects"] as const) {
      const command = element(`#${id}`);
      command.title = studioMessages[locale][id === "listProjects" ? "projectList" : id];
      command.textContent = studioBar[locale][id];
      command.setAttribute("aria-label", command.title);
    }
  }
  if (studioLayout) updateStudioBar();
  if (studio && openStudio) {
    const saveButton = element<HTMLButtonElement>("#saveProject");
    const openButton = element<HTMLButtonElement>("#openProject");
    const file = element<HTMLInputElement>("#projectFile");
    const dialog = element<HTMLDialogElement>("#replaceProjectDialog");
    const status = element("#projectStatus");
    let pending: Draft | undefined;
    const store = createStudioProjectStore();
    let info = projectInfo;
    let storedRevision = info ? initial.revision + operations.length : 0;
    if (info) activeStudio(info.id);
    let disposed = false;
    let switching = false;
    let timer: number | undefined;
    let writing: Promise<boolean> | undefined;
    async function flush(): Promise<boolean> {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      if (writing) {
        const ok = await writing;
        if (!ok || disposed) return false;
      }
      if (disposed) return false;
      const revision = engine.getDocumentMeta().revision;
      if (revision === storedRevision) return true;
      status.textContent = studioMessages[locale].projectSaving;
      const snapshot = [...operations];
      writing = store.save({
        name: info?.name ?? `${studioMessages[locale].defaultProjectName} ${new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date())}`,
        initial, operations: snapshot, expectedVersion: info?.version ?? null,
      }).then((saved) => {
        info = saved;
        storedRevision = revision;
        projectRevision = revision;
        if (!disposed) {
          activeStudio(saved.id);
          if (engine.getDocumentMeta().revision === revision) navigation.markClean();
          status.textContent = studioMessages[locale].projectStored;
        }
        return true;
      }, (error: unknown) => {
        if (!disposed) status.textContent = error instanceof Error && error.message === "revisionConflict"
          ? studioMessages[locale].projectConflict : studioMessages[locale].projectSaveError;
        return false;
      }).finally(() => { writing = undefined; });
      return writing;
    }
    scheduleProjectSave = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => { void flush(); }, 500);
    };
    flushProjectSave = flush;
    stopProjectSave = () => { disposed = true; if (timer !== undefined) window.clearTimeout(timer); };
    if (!info && operations.length) scheduleProjectSave();
    async function switchProject(draft: Draft) {
      if (switching || disposed) return;
      switching = true;
      try {
        // Keep this editor alive when its latest revision cannot be persisted.
        if (!(await flush()) || disposed) return;
        if (engine.getDocumentMeta().revision !== storedRevision) {
          if (!(await flush()) || disposed || engine.getDocumentMeta().revision !== storedRevision) return;
        }
        openStudio?.(draft);
      } finally { switching = false; }
    }
    const listPanel = element("#projectListPanel");
    const listItems = element("#projectListItems");
    element("#listProjects").onclick = async () => {
      listPanel.hidden = false;
      listItems.replaceChildren();
      try {
        const projects = await store.list();
        if (disposed) return;
        if (!projects.length) listItems.textContent = studioMessages[locale].noProjects;
        for (const project of projects) {
          const item = document.createElement("li");
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = project.name;
          if (project.id === initial.drawingId) button.disabled = true;
          button.onclick = async () => {
            try {
              const restored = await store.load(project.id);
              if (disposed) return;
              pending = { initial: restored.initial, engine: restored.engine, operations: restored.operations, projectInfo: restored.info };
              if (engine.getDocumentMeta().revision !== projectRevision) dialog.showModal();
              else await switchProject(pending);
            } catch { status.textContent = studioMessages[locale].projectError; }
          };
          item.append(button); listItems.append(item);
        }
      } catch { status.textContent = studioMessages[locale].projectSaveError; }
    };
    element("#closeProjectList").onclick = () => { listPanel.hidden = true; };
    saveButton.onclick = async () => {
      saveButton.disabled = true;
      const revision = engine.getDocumentMeta().revision;
      try {
        const bytes = await encodeStudioProject(initial, [...operations]);
        const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes).buffer], { type: "application/octet-stream" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `drawing-${drawingId}.jbdraw`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
        // A downloaded file protects this revision even if local storage is unavailable.
        projectRevision = revision;
        if (engine.getDocumentMeta().revision === revision) navigation.markClean();
        status.textContent = studioMessages[locale].projectSaved;
      } catch {
        status.textContent = studioMessages[locale].projectError;
      } finally {
        saveButton.disabled = false;
      }
    };
    openButton.onclick = () => file.click();
    file.onchange = async () => {
      const selected = file.files?.[0];
      file.value = "";
      if (!selected) return;
      try {
        if (selected.size > 9 * 1024 * 1024) throw Error("projectTooLarge");
        const restored = await restoreStudioProject(new Uint8Array(await selected.arrayBuffer()));
        const fork = await forkStudioProject(restored.initial, restored.operations);
        if (disposed) return;
        pending = { initial: fork.initial, engine: fork.engine, operations: fork.operations };
        if (engine.getDocumentMeta().revision !== projectRevision) dialog.showModal();
        else await switchProject(pending);
      } catch {
        status.textContent = studioMessages[locale].projectError;
      }
    };
    element("#cancelProject").onclick = () => { pending = undefined; dialog.close(); openButton.focus(); };
    element("#confirmProject").onclick = async () => {
      if (!pending) return;
      dialog.close();
      await switchProject(pending);
    };
    dialog.addEventListener("cancel", () => { pending = undefined; });
  }
  const fullscreenButton = element<HTMLButtonElement>("#fullscreen");
  const fullscreenStatus = element("#fullscreenStatus");
  let fullscreenState: FullscreenState = { active: false, available: false, pending: false };
  let fullscreenFailed = false;
  function renderFullscreen() {
    const t = drawingMessages[locale];
    fullscreenButton.textContent = t.fullscreen;
    fullscreenButton.disabled = !fullscreenState.available || fullscreenState.pending;
    fullscreenButton.setAttribute("aria-pressed", String(fullscreenState.active));
    fullscreenStatus.textContent = !fullscreenState.available ? t.fullscreenUnavailable : fullscreenFailed ? t.fullscreenFailed : "";
  }
  const fullscreen = bindFullscreen({
    element: element("#workspace"), button: fullscreenButton,
    onState(state) {
      fullscreenState = state;
      if (state.pending) fullscreenFailed = false;
      renderFullscreen();
    },
    onError() { fullscreenFailed = true; renderFullscreen(); },
  });
  const tool = element<HTMLSelectElement>("#tool");
  const pickerSource = element<HTMLSelectElement>("#pickerSource");
  const clear = element<HTMLButtonElement>("#clear");
  const clearDialog = element<HTMLDialogElement>("#clearDialog");
  const newDialog = studio ? element<HTMLDialogElement>("#newDrawingDialog") : undefined;
  if (newDialog) {
    const width = element<HTMLInputElement>("#studioWidth");
    const height = element<HTMLInputElement>("#studioHeight");
    const error = element("#studioSizeError");
    element("#newDrawing").onclick = () => {
      width.value = String(initial.width);
      height.value = String(initial.height);
      error.hidden = true;
      newDialog.showModal();
    };
    element("#cancelNew").onclick = () => newDialog.close();
    element("#confirmNew").onclick = async () => {
      const dimensions = parseStudioSize(width.value, height.value);
      if (!dimensions) {
        error.hidden = false;
        return;
      }
      const query = new URLSearchParams({ width: String(dimensions.width), height: String(dimensions.height) });
      if (!(await flushProjectSave())) {
        newDialog.close();
        return;
      }
      activeStudio(null);
      navigation?.allowNavigation();
      window.location.replace(`/studio/${locale}?${query}`);
    };
  }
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
  const zoom = element<HTMLInputElement>("#zoom");
  const zoomOutput = element<HTMLOutputElement>('output[for="zoom"]');
  const notice = element("#notice");
  let journalBudget: JournalBudgetState = budget;
  function renderJournalBudget() {
    const node = element("#journalBudgetNotice");
    node.hidden = journalBudget === "normal";
    const t = drawingMessages[locale];
    node.textContent = journalBudget === "full" ? t.journalBudgetFull : journalBudget === "warning" ? t.journalBudgetWarning : "";
  }
  renderJournalBudget();
  type Status = "notice" | "restored" | "saving" | "saved" | "saveError" | "saveConflict" | "loadError";
  let currentStatus: Status = "notice";
  function status(value: Status) {
    currentStatus = value;
    notice.dataset.state = value;
    notice.dataset.revision = String(engine.getDocumentMeta().revision);
    notice.textContent = studio || game ? "" : drawingMessages[locale][value];
  }
  status(game || studio ? "notice" : canSave ? (operations.length ? "restored" : "notice") : "loadError");
  let running = false;
  let dirty = false;
  let writeTail: Promise<unknown> = Promise.resolve();
  let checkpointAttempted = false;
  function serializeWrite<T>(write: () => Promise<T>): Promise<T> {
    const result = writeTail.then(write);
    writeTail = result.then(() => undefined, () => undefined);
    return result;
  }
  function checkpointStroke() {
    if (!canSave || !strokeOwner) return;
    const draft = engine.getLocalInputDraft();
    if (!draft) return;
    const snapshot = [...operations];
    const owner = strokeOwner.id;
    checkpointAttempted = true;
    void serializeWrite(() => savePenJournalCheckpoint(scope, initial, snapshot, draft, owner)).catch((error: unknown) => {
      status(error instanceof Error && error.message === "revisionConflict" ? "saveConflict" : "saveError");
    });
  }
  let editableLayer: ReturnType<typeof bindEditableLayer> | undefined;
  function editableLabels() {
    const t = drawingMessages[locale];
    return { select: t.editableSelect, create: t.editableCreate, blocked: t.editableBlocked,
      selectAction: t.editableSelectAction, createAction: t.editableCreateAction };
  }
  function refreshEditableLayer() {
    if (!editableLayer) return;
    const simple = surface.mode?.getMode() !== "advanced";
    element("#simpleLayerGuard").hidden = !simple;
    if (simple) {
      const state = editableLayer.getState();
      if (state.kind === "select" && engine.selectLayer(LayerId.parse(state.layerId)).ok) updateTool();
    }
    editableLayer.refresh();
    clear.disabled = game ? !canClearLayer() :
      !session.document.getHistory().canUndo || (simple && editableLayer.getState().kind !== "ready");
  }
  async function save() {
    dirty = false;
    try {
      const snapshot = [...operations];
      const owner = strokeOwner?.id;
      const result = await serializeWrite(() => savePenJournal(scope, initial, snapshot, owner));
      journalBudget = result.budget;
      renderJournalBudget();
      if (!dirty && result.revision === operations.length && !result.discarded && !engine.getLocalInputDraft()) {
        checkpointAttempted = false;
        navigation.markClean();
        status("saved");
      }
    } catch (error) {
      if ((error instanceof Error && error.message === "journalTooLarge") || operations.length > MAX_JOURNAL_OPERATIONS) {
        journalBudget = "full";
        renderJournalBudget();
      }
      status(error instanceof Error && error.message === "revisionConflict" ? "saveConflict" : "saveError");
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
  if (!engine.getDocumentMeta().orderedLayers[0]) throw Error("missingLayer");
  let lastTool = tool.value;
  let selectionMode = false;
  let copiedSelection: { selection: NonNullable<ReturnType<ReturnType<typeof bindEditorSelection>["getSelection"]>>; layerId: ReturnType<typeof engine.getActiveLayer> } | undefined;
  const paintEvents = new AbortController();
  const paintSignal = paintEvents.signal;
  const dock = element<HTMLElement>("#paintLayerDock");
  dock.append(layerPanel);
  const layerToggle = element<HTMLButtonElement>("#paintLayers");
  let dockOpen = true;
  function showDock() {
    dock.hidden = !dockOpen;
    layerToggle.setAttribute("aria-expanded", String(dockOpen));
    const label = dockOpen ? drawingMessages[locale].hideLayers : drawingMessages[locale].showLayers;
    layerToggle.setAttribute("aria-label", label);
    layerToggle.title = paintShortcutTitle(label, "layers");
    const caption = layerToggle.querySelector("span");
    if (caption) caption.textContent = drawingMessages[locale].layers;
  }
  layerToggle.addEventListener("click", () => {
    dockOpen = !dockOpen;
    showLayers.checked = dockOpen;
    showLayers.dispatchEvent(new Event("change", { bubbles: true }));
    showDock();
  }, { signal: paintSignal });
  element("#paintZoom").addEventListener("click", () => {
    element<HTMLInputElement>("#zoom").focus();
    element("#viewControls").scrollIntoView({ block: "nearest" });
  }, { signal: paintSignal });
  const paintButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-paint-tool]"));
  const swatches = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-paint-color]"));
  // The page uses a nonce-based style policy, so set individual CSS properties via the DOM.
  for (const button of swatches) button.style.backgroundColor = button.dataset.paintColor?.slice(0, 7) ?? "";
  const customColor = element<HTMLInputElement>("#paintCustomColor");
  const paintSize = element<HTMLInputElement>("#paintSize");
  const paintOpacity = element<HTMLInputElement>("#paintOpacity");
  const alphaControl = element<HTMLInputElement>("#colorAlpha");
  function paintRefresh() {
    const t = drawingMessages[locale];
    for (const button of paintButtons) {
      const key = button.dataset.paintTool as keyof typeof import("@jackbox/drawing-ui/shortcuts").paintShortcutKeys;
      button.title = paintShortcutTitle(t[key], key);
      button.setAttribute("aria-label", t[key]);
      button.setAttribute("aria-pressed", String(key === (selectionMode ? "selection" : tool.value)));
    }
    for (const button of swatches) {
      const entry = drawingPalette.find(({ value }) => value.slice(0, 7).toLowerCase() === button.dataset.paintColor?.slice(0, 7).toLowerCase());
      if (entry) { button.title = t[entry.key]; button.setAttribute("aria-label", t[entry.key]); }
      button.setAttribute("aria-pressed", String(button.dataset.paintColor?.slice(0, 7).toLowerCase() === color.value.toLowerCase()));
    }
    customColor.value = color.value;
    const customSwatch = customColor.parentElement;
    const customSelected = !swatches.some((button) => button.dataset.paintColor?.slice(0, 7).toLowerCase() === color.value.toLowerCase());
    customSwatch?.classList.toggle("custom-swatch-selected", customSelected);
    if (customSwatch) {
      customSwatch.style.backgroundColor = customSelected ? color.value : "";
      customSwatch.title = `${t.customColor}: ${color.value}`;
    }
    paintSize.value = size.value;
    paintOpacity.value = alphaControl.value;
    element("#paintSizeOutput").textContent = `${size.value} px`;
    element("#paintOpacityOutput").textContent = `${alphaControl.value}%`;
    element("#paintSizeLabel").textContent = t.brushSize;
    element("#paintOpacityLabel").textContent = t.brushOpacity;
    customColor.setAttribute("aria-label", t.customColor);
    dock.setAttribute("aria-label", t.layers);
    const adjustable = ["pen", "brush", "eraser", "line", "rectangle", "ellipse"].includes(tool.value);
    element<HTMLElement>("#paintBrushControls").hidden = !studioLayout && !adjustable;
    if (studioLayout) paintSize.disabled = paintOpacity.disabled = !adjustable || selectionMode;
    showDock();
  }
  for (const button of paintButtons) button.addEventListener("click", () => {
    const key = button.dataset.paintTool;
    selectionMode = key === "selection";
    if (!selectionMode) selection.setSelection(null);
    if (selectionMode) { element<HTMLElement>("#paintSelectionActions").hidden = false; selection.refresh(); paintRefresh(); return; }
    element<HTMLElement>("#paintSelectionActions").hidden = true;
    if (drawingTools.some((toolKey) => toolKey === key)) {
      tool.value = key ?? "pen";
      tool.dispatchEvent(new Event("change", { bubbles: true }));
    }
    paintRefresh();
  }, { signal: paintSignal });
  for (const button of swatches) button.addEventListener("click", () => {
    if (button.dataset.paintColor) editorControls.setColor(button.dataset.paintColor);
  }, { signal: paintSignal });
  customColor.addEventListener("input", () => editorControls.setColor(customColor.value), { signal: paintSignal });
  paintSize.addEventListener("input", () => {
    size.value = paintSize.value; size.dispatchEvent(new Event("input", { bubbles: true }));
    paintRefresh();
  }, { signal: paintSignal });
  paintOpacity.addEventListener("input", () => {
    alphaControl.value = paintOpacity.value; alphaControl.dispatchEvent(new Event("input", { bubbles: true }));
    paintRefresh();
  }, { signal: paintSignal });

  const sessionOptions: Parameters<typeof bindEditorSession<DrawingOperation, ReturnType<typeof bindPenCanvas>>>[0] = {
    document: {
      port: engine, journal: game ? [] : operations,
      onOperation: handleOperation, onHistoryChange: handleHistoryChange,
    },
    surface: {
      createView: () => bindPenCanvas(canvas, engine),
      history: {
        undoButton: undo,
        redoButton: redo,
        undo: () => { if ((!gameHistory || gameHistory.canUndo) && !game?.failed && engine.undo().ok) view.refresh(); },
        redo: () => { if ((!gameHistory || gameHistory.canRedo) && !game?.failed && engine.redo().ok) view.refresh(); },
      },
      mode: {
        button: modeSwitch,
        status: modeStatus,
        advancedPanels: [element("#advancedPanels")],
        labels: modeLabels(),
        initialMode: studioLayout || readPanelSetting(guestEditorModeKey) === "advanced" ? "advanced" : "simple",
      },
      viewport: {
        wheelTarget: canvas,
        zoom, output: zoomOutput,
        zoomIn: element("#zoomIn"), zoomOut: element("#zoomOut"),
        panUp: element("#panUp"), panDown: element("#panDown"),
        panLeft: element("#panLeft"), panRight: element("#panRight"), reset: element("#centerView"),
      },
    },
    controls: {
      tools: { select: tool },
      color: {
        color, hex: element("#colorHex"), alpha: element("#colorAlpha"),
        rgb: { red: element("#colorRed"), green: element("#colorGreen"), blue: element("#colorBlue") },
        alphaOutput: element('output[for="colorAlpha"]'), palette: element("#palette"),
      },
      settings: { size, sizeOutput: output, tolerance, toleranceOutput, filled, textSize, textSizeOutput: element('output[for="textSize"]') },
      onChange: handleControlChange,
    },
    toolActions: (canvasView) => ({
      canvas,
      getAction: () => !selectionMode && (tool.value === "text" || tool.value === "picker") ? tool.value : null,
      clientToDocument: (x, y) => canvasView.clientToDocument(x, y),
      onPick: handlePick,
      onText: handleText,
    }),
  };
  const session = studio ? bindStudioEditor(canvas, studio, sessionOptions) : bindEditorSession(sessionOptions);
  const { surface } = session;
  const pan = bindCanvasPan({
    wrapper: element(".paper"), canvas, viewport: surface.view,
    onChange: () => { surface.viewport?.refresh(); brushCursor.refresh(); selection.refresh(); },
  });
  const touchViewport = bindTouchViewport({
    wrapper: element(".paper"), canvas, viewport: surface.view,
    cancelStroke: () => surface.view.cancelInput(),
    onChange: () => { surface.viewport?.refresh(); brushCursor.refresh(); selection.refresh(); },
  });
  clear.disabled = game ? !canClearLayer() : !session.document.getHistory().canUndo;
  const view = surface.view;
  if (!session.controls) throw Error("missingControls");
  const editorControls = session.controls;
  if (game) {
    const submit = element<HTMLButtonElement>("#submit");
    if (studioLayout) {
      element(".studio-quick").append(notice, element(".game-drawing-actions"));
      element(".studio header").insertBefore(element("#game-clock"), language);
    }
    const refreshGameState = () => {
      submit.disabled = game.failed || game.pending > 0;
      if (game.failed) {
        canvas.style.pointerEvents = "none";
        for (const panel of document.querySelectorAll<HTMLElement>("#advancedPanels,.paint-ribbon,.paint-stage,#quickFilters,#colorDialog,.tools"))
          panel.inert = true;
        notice.textContent = document.body.dataset.failed ?? "";
      } else {
        notice.textContent = game.pending ? document.body.dataset.saving ?? "" : document.body.dataset.saved ?? "";
        if (!game.pending) navigation?.markClean();
      }
    };
    for (const selector of ["#exportPng", "#openReadonly"])
      element<HTMLElement>(selector).hidden = true;
    document.addEventListener("gameSaveState", refreshGameState);
    submit.disabled = false;
    submit.addEventListener("click", async () => {
      submit.disabled = true;
      try {
        await game.submit();
        navigation?.allowNavigation();
        location.href = `/play/${locale}`;
      } catch {
        notice.textContent = document.body.dataset.failed ?? "";
        submit.disabled = game.failed;
      }
    });
    cleanupGame = () => document.removeEventListener("gameSaveState", refreshGameState);
  }
  let selectionFrame: number | undefined;
  const selection = bindEditorSelection({
    canvas, enabled: () => selectionMode,
    clientToDocument: (x, y) => view.clientToDocument(x, y),
    getViewport: () => view.getViewport(),
    onMoveEnd(value) {
      if (!commitSelection("move", value) || value.degrees !== 0) return;
      const { translation } = value;
      selection.setSelection({ ...value,
        from: { ...value.from, x: Math.max(0, Math.min(1, value.from.x + translation.x)), y: Math.max(0, Math.min(1, value.from.y + translation.y)) },
        to: { ...value.to, x: Math.max(0, Math.min(1, value.to.x + translation.x)), y: Math.max(0, Math.min(1, value.to.y + translation.y)) },
        translation: { x: 0, y: 0 }, degrees: 0,
      });
    },
    onChange(value) {
      if (selectionFrame !== undefined) cancelAnimationFrame(selectionFrame);
      if (!value || (!value.translation.x && !value.translation.y && !value.degrees)) {
        selectionFrame = undefined;
        engine.cancelSelectionPreview();
        view.refresh();
      } else {
        selectionFrame = requestAnimationFrame(() => {
          selectionFrame = undefined;
          engine.previewSelection({ layerId: engine.getActiveLayer(), ...value });
          view.refresh();
        });
      }
      element<HTMLElement>("#paintSelectionActions").hidden = !selectionMode;
      const degrees = element<HTMLInputElement>("#selectionDegrees");
      if (value) degrees.value = String(value.degrees);
      for (const id of ["selectionApply", "selectionDelete", "selectionCopy", "selectionCancel"])
        element<HTMLButtonElement>(`#${id}`).disabled = !value;
      element<HTMLButtonElement>("#selectionPaste").disabled = !copiedSelection;
    },
  });
  const selectionDegrees = element<HTMLInputElement>("#selectionDegrees");
  selectionDegrees.addEventListener("input", () => {
    const current = selection.getSelection();
    const degrees = selectionDegrees.valueAsNumber;
    if (current && Number.isFinite(degrees) && degrees >= -360 && degrees <= 360)
      selection.setTransform({ translation: current.translation, degrees });
  }, { signal: paintSignal });
  function commitSelection(mode: "move" | "delete" | "copy", saved = selection.getSelection(), source = engine.getActiveLayer()) {
    if (!saved || game?.failed || !canEditLayer(source)) return false;
    const op = DrawingOperation.safeParse({
      formatVersion: 1, drawingId, opId: OperationId.parse(crypto.randomUUID()),
      baseRevision: engine.getDocumentMeta().revision, kind: "selectionTransform",
      payload: { layerId: source, ...saved, mode, ...(mode === "copy" ? { newLayerId: LayerId.parse(crypto.randomUUID()),
        name: drawingMessages[locale].layerName.replace("{index}", String(engine.getDocumentMeta().orderedLayers.length + 1)) } : {}) },
    });
    if (!op.success || !engine.applyOperation(op.data).ok) return false;
    updateTool();
    view.refresh();
    renderLayerControls();
    selection.setSelection(null);
    return true;
  }
  element("#selectionApply").addEventListener("click", () => commitSelection("move"), { signal: paintSignal });
  element("#selectionDelete").addEventListener("click", () => commitSelection("delete"), { signal: paintSignal });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Delete" || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      !selectionMode || !selection.getSelection()) return;
    const target = event.target;
    if (target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input, textarea, select, [role='textbox'], dialog"))) return;
    event.preventDefault();
    commitSelection("delete");
  }, { signal: paintSignal });
  element("#selectionCopy").addEventListener("click", () => {
    const current = selection.getSelection();
    if (current) {
      copiedSelection = { selection: current, layerId: engine.getActiveLayer() };
      element<HTMLButtonElement>("#selectionPaste").disabled = false;
    }
  }, { signal: paintSignal });
  element("#selectionPaste").addEventListener("click", () => {
    if (copiedSelection) commitSelection("copy", copiedSelection.selection, copiedSelection.layerId);
  }, { signal: paintSignal });
  element("#selectionCancel").addEventListener("click", () => selection.setSelection(null), { signal: paintSignal });
  const brushCursor = bindBrushCursor(canvas, () => ({
    documentWidth: initial.width, documentHeight: initial.height,
    sizePx: editorControls.getState().settings.sizePx, zoom: view.getViewport().zoom,
    enabled: !selectionMode && ["pen", "brush", "eraser", "line", "rectangle", "ellipse"].includes(tool.value),
  }));
  const cursorEvents = new AbortController();
  const cursorRefresh = () => brushCursor.refresh();
  canvas.addEventListener("wheel", cursorRefresh, { signal: cursorEvents.signal });
  const viewControls = element("#viewControls");
  viewControls.addEventListener("input", () => selection.refresh(), { signal: paintSignal });
  viewControls.addEventListener("click", () => selection.refresh(), { signal: paintSignal });
  canvas.addEventListener("wheel", () => selection.refresh(), { signal: paintSignal });
  viewControls.addEventListener("input", cursorRefresh, { signal: cursorEvents.signal });
  viewControls.addEventListener("click", cursorRefresh, { signal: cursorEvents.signal });
  function handleControlChange(state: EditorControlState) {
    selectionMode = false;
    selection.setSelection(null);
    paintRefresh();
    if (state.tool !== lastTool) {
      lastTool = state.tool;
      textError.hidden = true;
      caption.removeAttribute("aria-invalid");
      updateHint();
    }
    updateTool();
  }
  paintRefresh();
  element("#workspace").hidden = false;
  element("#unavailable").hidden = true;
  view.refresh();
  language.disabled = false;

  type FilterMessage = FilterSessionMessage;
  let filterRemovalMessage: "removed" | "failed" | undefined;
  const filterSession = createFilterSession({
    getContext() {
      const meta = engine.getDocumentMeta();
      const activeId = engine.getActiveLayer();
      const target = filterTargetControls.getTarget() === "composite" ? "composite" : activeId;
      const layer = meta.orderedLayers.find((entry) => entry.id === activeId);
      const available = filterTargetAvailability({ supported: allLayersEditable() && (meta.engineVersion === "0.13.0" || meta.engineVersion === "0.14.0" || meta.engineVersion === "0.15.0" || meta.engineVersion === DRAWING_ENGINE_VERSION), activeId, layers: panelLayers() });
      const availability = target === "composite" ? (available.composite ? "available" : "locked")
        : available.layer ? "available" : layer && !layer.locked && !layer.visible ? "hidden" : "locked";
      return { target, revision: meta.revision, availability };
    },
    getSettings: () => ({ preset: filterControls.getPreset(), intensity: filterControls.getIntensity() }),
    preview: (settings) => engine.previewFilter({ ...settings, target: settings.target === "composite" ? "composite" : LayerId.parse(settings.target) }),
    cancel: () => { engine.cancelFilterPreview(); },
    commit: () => engine.commitFilter(),
    refresh: () => view.refresh(),
  });
  const resetFilterPreview = filterSession.reset;
  const quickFilters = studioLayout ? element<HTMLDetailsElement>("#quickFilters") : null;
  const quickButtons = quickFilters ? Array.from(filterPreset.options, option => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.preset = option.value;
    button.onclick = () => {
      quickFilters.open = false;
      quickFilters.querySelector("summary")?.focus();
      if (filterSession.getTarget() !== undefined) resetFilterPreview("cancelled");
      filterPreset.value = option.value;
      if (filterSession.preview()) filterSession.commit();
      renderFilterControls();
    };
    element("#quickChoices").append(button);
    return { button, option };
  }) : [];
  if (quickFilters) {
    if (!game) quickFilters.after(exportPng, element("#openReadonly"), exportPngStatus);
    const options = element<HTMLDetailsElement>("#filterOptions");
    const cancelHiddenPreview = () => {
      if ((!quickFilters.open || !options.open) && filterSession.getTarget() !== undefined) {
        resetFilterPreview("cancelled");
        renderFilterControls();
      }
    };
    quickFilters.ontoggle = options.ontoggle = cancelHiddenPreview;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !quickFilters.contains(event.target)) quickFilters.open = false;
    };
    document.addEventListener("pointerdown", closeOutside, { signal: paintSignal });
    document.addEventListener("focusin", closeOutside, { signal: paintSignal });
    quickFilters.onkeydown = event => {
      if (event.key === "Escape" && quickFilters.open) {
        event.stopPropagation();
        quickFilters.open = false;
        quickFilters.querySelector("summary")?.focus();
      }
    };
  }

  function renderFilterControls() {
    const meta = engine.getDocumentMeta();
    filterTargetControls.refresh();
    element("#filterTargetHint").hidden = meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION;
    element<HTMLOptionElement>("#filterContrastOption").disabled =
      meta.engineVersion !== "0.4.0" && meta.engineVersion !== "0.5.0" && meta.engineVersion !== "0.6.0" && meta.engineVersion !== "0.7.0" && meta.engineVersion !== "0.8.0" && meta.engineVersion !== "0.9.0" && meta.engineVersion !== "0.10.0" && meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION;
    element<HTMLOptionElement>("#filterVividOption").disabled = meta.engineVersion !== "0.7.0" && meta.engineVersion !== "0.8.0" && meta.engineVersion !== "0.9.0" && meta.engineVersion !== "0.10.0" && meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION;
    element<HTMLOptionElement>("#filterPixelateOption").disabled = meta.engineVersion !== "0.8.0" && meta.engineVersion !== "0.9.0" && meta.engineVersion !== "0.10.0" && meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION;
    element<HTMLOptionElement>("#filterBlurOption").disabled = meta.engineVersion !== "0.9.0" && meta.engineVersion !== "0.10.0" && meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION;
    element<HTMLOptionElement>("#filterNeonOption").disabled = meta.engineVersion !== "0.10.0" && meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION;
    element<HTMLOptionElement>("#filterSepiaOption").disabled = meta.engineVersion === "0.1.0" || meta.engineVersion === "0.2.0";
    element<HTMLOptionElement>("#filterGrayscaleOption").disabled = meta.engineVersion === "0.1.0";
    if (filterPreset.selectedOptions[0]?.disabled) filterPreset.value = "invert";
    const preset = filterControls.getPreset();
    const activeId = engine.getActiveLayer();
    const activeIndex = meta.orderedLayers.findIndex((layer) => layer.id === activeId);
    const activeLayer = meta.orderedLayers[activeIndex];
    const target = filterTargetControls.getTarget() === "composite" ? "composite" : activeId;
    const layerName = target === "composite" ? drawingMessages[locale].filterCompositeName : activeLayer ? displayLayerName(activeLayer.name) : "";
    const availability = filterTargetAvailability({ supported: allLayersEditable() && (meta.engineVersion === "0.13.0" || meta.engineVersion === "0.14.0" || meta.engineVersion === "0.15.0" || meta.engineVersion === DRAWING_ENGINE_VERSION), activeId, layers: panelLayers() });
    const layerIsAvailable = target === "composite" ? availability.composite : availability.layer;
    filterSession.sync();
    const previewActive = filterSession.getTarget() !== undefined;
    const filterMessage = filterSession.getMessage();

    let message: FilterMessage;
    if (target === "composite" && !availability.composite) message = "locked";
    else if (target !== "composite" && !activeLayer?.locked && activeLayer && !activeLayer.visible) message = "hidden";
    else if (!layerIsAvailable) message = "locked";
    else if (previewActive) message = "previewing";
    else if (filterMessage === "cancelled" || filterMessage === "stale" || filterMessage === "failed")
      message = filterMessage;
    else if (
      meta.committedFilters.some(
        (filter) => filter.target === target && filter.preset === preset,
      )
    )
      message = "applied";
    else message = "ready";

    const t = drawingMessages[locale];
    const statusKeys: Record<FilterMessage, "filterReady" | "filterPreviewing" | "filterCancelled" | "filterAppliedInvert" | "filterAppliedGrayscale" | "filterAppliedSepia" | "filterAppliedContrast" | "filterAppliedVivid" | "filterAppliedPixelate" | "filterAppliedBlur" | "filterAppliedNeon" | "filterLocked" | "filterHidden" | "filterStale" | "filterFailed"> = {
      ready: "filterReady",
      previewing: "filterPreviewing",
      cancelled: "filterCancelled",
      applied: preset === "neon" ? "filterAppliedNeon" : preset === "blur" ? "filterAppliedBlur" : preset === "pixelate" ? "filterAppliedPixelate" : preset === "vivid" ? "filterAppliedVivid" : preset === "contrast" ? "filterAppliedContrast" : preset === "sepia" ? "filterAppliedSepia" : preset === "grayscale" ? "filterAppliedGrayscale" : "filterAppliedInvert",
      locked: "filterLocked",
      hidden: "filterHidden",
      stale: "filterStale",
      failed: "filterFailed",
    };
    const presetText = preset === "neon" ? t.filterNeonName : preset === "blur" ? t.filterBlurName : preset === "pixelate" ? t.filterPixelateName : preset === "vivid" ? t.filterVividName : preset === "contrast" ? t.filterContrastName : preset === "sepia" ? t.filterSepiaName : preset === "grayscale" ? t.filterGrayscaleName : t.filterInvertName;
    const statusText = t[statusKeys[message]];
    if (quickFilters) {
      const summary = element("#quickFilters summary");
      const optionsLabel = element("#filterOptions summary");
      if (optionsLabel.textContent !== t.filterPanel) optionsLabel.textContent = t.filterPanel;
      if (summary.textContent !== t.showFilters) summary.textContent = t.showFilters;
      for (const { button, option } of quickButtons) {
        button.textContent = option.text;
        button.disabled = option.disabled || !layerIsAvailable;
      }
      const feedback = element("#quickStatus");
      const next = message === "ready" ? "" : statusText.replace("{name}", layerName).replace("{filter}", presetText);
      if (feedback.textContent !== next) feedback.textContent = next;
    }

    filterControls.render({
      available: layerIsAvailable,
      previewActive,
      statusText: statusText.replace("{name}", layerName).replace("{filter}", presetText),
    });
    const names: Partial<Record<typeof preset, string>> = {
      invert: t.filterInvertName, grayscale: t.filterGrayscaleName,
      sepia: t.filterSepiaName, contrast: t.filterContrastName, vivid: t.filterVividName, pixelate: t.filterPixelateName, blur: t.filterBlurName, neon: t.filterNeonName,
    };
    const entries = meta.committedFilters.flatMap((filter, index) => {
      if (filter.target !== target) return [];
      const name = names[filter.preset as typeof preset] ?? t.filterHistory;
      return [{ index, label: `${index + 1} · ${name} · ${Math.round(filter.intensity * 100)}%` }];
    });
    const supportsRemoval = meta.engineVersion === "0.5.0" || meta.engineVersion === "0.6.0" || meta.engineVersion === "0.7.0" || meta.engineVersion === "0.8.0" || meta.engineVersion === "0.9.0" || meta.engineVersion === "0.10.0" || meta.engineVersion === "0.11.0" || meta.engineVersion === "0.12.0" || meta.engineVersion === "0.13.0" || meta.engineVersion === "0.14.0" || meta.engineVersion === "0.15.0" || meta.engineVersion === DRAWING_ENGINE_VERSION;
    filterRemoval.refresh(entries, supportsRemoval && layerIsAvailable);
    element("#filterRemovalStatus").textContent = !supportsRemoval ? t.filterRemoveUnavailable
      : filterRemovalMessage === "removed" ? t.filterRemoved
      : filterRemovalMessage === "failed" ? t.filterRemoveFailed
      : !entries.length ? t.filterNone : "";
  }

  function previewFilter() {
    filterSession.preview();
    renderFilterControls();
  }

  function commitFilterPreview() {
    filterSession.commit();
    renderFilterControls();
    filterControls.focusPreview();
  }

  const filterIntensity = element<HTMLInputElement>("#filterIntensity");
  const filterTargetControls = bindFilterTarget({
    select: element("#filterTarget"), layerOption: element("#filterTargetLayer"), compositeOption: element("#filterTargetComposite"),
    getState() {
      const meta = engine.getDocumentMeta();
      return { supported: allLayersEditable() && (meta.engineVersion === "0.13.0" || meta.engineVersion === "0.14.0" || meta.engineVersion === "0.15.0" || meta.engineVersion === DRAWING_ENGINE_VERSION), activeId: engine.getActiveLayer(), layers: panelLayers() };
    },
    onChange() {
      if (filterSession.getTarget() !== undefined) resetFilterPreview("cancelled");
      renderFilterControls();
    },
  });
  const filterIntensityOutput = element<HTMLOutputElement>("#filterIntensityOutput");
  const filterControls = bindFilterPanel({
    preset: filterPreset,
    intensity: filterIntensity,
    intensityOutput: filterIntensityOutput,
    preview: element("#filterPreview"),
    original: element("#filterOriginal"),
    apply: element("#filterApply"),
    status: element("#filterStatus"),
    onIntensityChange() {
      if (filterSession.getTarget() !== undefined) previewFilter();
    },
    onPresetChange() {
      if (filterSession.getTarget() !== undefined) resetFilterPreview("cancelled");
      renderFilterControls();
    },
    onPreview: previewFilter,
    onOriginal() {
      resetFilterPreview("cancelled");
      renderFilterControls();
      filterControls.focusPreview();
    },
    onApply: commitFilterPreview,
  });
  const filterRemoval = bindFilterRemoval({
    select: element<HTMLSelectElement>("#filterHistory"), remove: element<HTMLButtonElement>("#filterRemove"), focusFallback: element("#filterPreview"),
    onRemove(index) {
      const op = DrawingOperation.safeParse({
        formatVersion: initial.formatVersion, drawingId, opId: OperationId.parse(crypto.randomUUID()),
        baseRevision: engine.getDocumentMeta().revision, kind: "filterRemove", payload: { index },
      });
      const result = op.success && engine.applyOperation(op.data).ok;
      filterRemovalMessage = result ? "removed" : "failed";
      if (result) view.refresh();
      renderFilterControls();
    },
  });
  function readPanelSetting(key: string): unknown {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : undefined;
    } catch {
      return undefined;
    }
  }
  function savePanelSetting(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Keep the current preferences for this session.
    }
  }
  const panelStorageKey = "jackbox:editor-panels:v1";
  const panelOrderKey = "jackbox:editor-panel-order:v1";
  const panelSizeKey = "jackbox:editor-panel-size:v1";
  const showLayers = element<HTMLInputElement>("#showLayers");
  const showFilters = element<HTMLInputElement>("#showFilters");
  const extraPanels = ["tools", "colors", "history"] as const;
  const groupFor = (id: typeof extraPanels[number]) => element(`#${id}Group`);
  const toggleFor = (id: typeof extraPanels[number]) => element<HTMLInputElement>(`#show${id[0]?.toUpperCase()}${id.slice(1)}`);
  function applyPanelVisibility(visibility: PanelVisibility) {
    if (!visibility.filters && filterSession.getTarget() !== undefined) resetFilterPreview("cancelled");
    dockOpen = visibility.layers !== false;
    showDock();
    setPanelVisibility(layerPanel, true, showLayers);
    if (studioLayout) {
      renderFilterControls();
      return;
    }
    setPanelVisibility(filterPanel, visibility.filters !== false, showFilters);
    for (const id of extraPanels) {
      const simple = surface.mode?.getMode() !== "advanced";
      setPanelVisibility(groupFor(id), simple || visibility[id] !== false, toggleFor(id));
    }
    renderFilterControls();
  }
  const panelPreferences = bindPanelPreferences({
    panels: [{ id: "layers", toggle: showLayers }, { id: "filters", toggle: showFilters },
      ...extraPanels.map((id) => ({ id, toggle: toggleFor(id) }))],
    reset: element<HTMLButtonElement>("#resetPanels"),
    initial: readPanelSetting(panelStorageKey),
    onChange(visibility) {
      applyPanelVisibility(visibility);
      savePanelSetting(panelStorageKey, visibility);
    },
  });
  applyPanelVisibility(panelPreferences.getVisibility());
  const advancedPanels = element("#advancedPanels");
  const toolBar = element(".tools");
  function applyPanelOrder(order: string[]) {
    if (studioLayout) {
      element("#filterOptions").append(filterPanel);
      element(".paint-ribbon").append(groupFor("colors"), groupFor("history"), groupFor("tools"));
      return;
    }
    applyPanelLayout({
      panels: [
        { id: "filters", element: filterPanel, toggle: showFilters },
        ...extraPanels.map((id) => ({ id, element: groupFor(id), toggle: toggleFor(id), inSimpleToolbar: true })),
      ],
      order, visibility: panelPreferences.getVisibility(), mode: surface.mode?.getMode() ?? "simple",
      advanced: advancedPanels, toolbar: toolBar, toolbarBefore: element("#exportPng"),
    });
  }
  const resetPanels = element<HTMLButtonElement>("#resetPanels");
  const panelOrder = bindPanelOrder({
    panels: [
      { id: "filters", up: element("#moveFiltersUp"), down: element("#moveFiltersDown") },
      ...extraPanels.map((id) => {
        const name = id[0]?.toUpperCase() + id.slice(1);
        return { id, up: element<HTMLButtonElement>(`#move${name}Up`), down: element<HTMLButtonElement>(`#move${name}Down`) };
      }),
    ],
    reset: resetPanels,
    initial: readPanelSetting(panelOrderKey),
    onChange(order) {
      applyPanelOrder(order);
      savePanelSetting(panelOrderKey, order);
    },
  });
  applyPanelOrder(panelOrder.getOrder());
  function applyPanelSize(size: PanelSize) {
    advancedPanels.dataset.panelSize = size;
  }
  const panelSize = bindPanelSize({
    select: element("#panelSize"), reset: resetPanels, initial: readPanelSetting(panelSizeKey),
    onChange(size) {
      applyPanelSize(size);
      savePanelSetting(panelSizeKey, size);
    },
  });
  applyPanelSize(panelSize.getSize());
  modeSwitch.addEventListener("click", () => {
    savePanelSetting(guestEditorModeKey, surface.mode?.getMode() ?? "simple");
    applyPanelOrder(panelOrder.getOrder());
    refreshEditableLayer();
    if (surface.mode?.getMode() === "simple" && filterSession.getTarget() !== undefined) {
      resetFilterPreview("cancelled");
      renderFilterControls();
    }
  });
  renderFilterControls();

  language.onclick = () => {
    if (game) {
      location.href = `/play/draw/${locale === "sv" ? "en" : "sv"}`;
      return;
    }
    locale = locale === "sv" ? "en" : "sv";
    renderJournalBudget();
    document.documentElement.lang = locale;
    const t = drawingMessages[locale];
    document.title = studio ? studioMessages[locale].title : t.title;
    element("h1").textContent = document.title;
    if (studioLayout && !studio) updateStudioBar();
    if (studio) element("#studioIntro").textContent = studioMessages[locale].intro;
    if (studio) {
      for (const [id, key] of [["newDrawing", "newDrawing"], ["newQuestion", "newQuestion"],
        ["newWarning", "newWarning"], ["confirmNew", "confirmNew"], ["cancelNew", "cancelNew"],
        ["studioWidthLabel", "width"], ["studioHeightLabel", "height"], ["studioSizeError", "sizeError"],
        ["saveProject", "saveProject"], ["openProject", "openProject"], ["replaceProjectQuestion", "replaceQuestion"],
        ["confirmProject", "replaceConfirm"], ["replaceProjectWarning", "replaceWarning"],
        ["listProjects", "projectList"], ["projectListTitle", "projectList"]] as const)
        element(`#${id}`).textContent = studioMessages[locale][key];
      updateStudioBar();
      element("#replaceProjectWarning").textContent = studioMessages[locale].replaceWarning;
      element("#cancelProject").textContent = studioMessages[locale].cancelNew;
      element("#projectStatus").textContent = "";
    }
    const back = element<HTMLAnchorElement>("#back");
    back.href = locale === "sv" ? "/" : "/?lang=en";
    back.textContent = t.back;
    language.textContent = t.language;
    language.lang = locale === "sv" ? "en" : "sv";
    renderFullscreen();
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
    element("#textDraftTitle").textContent = t.textDraftTitle;
    element("#textDraftLabel").textContent = t.textLabel;
    element("#textDraftCancel").textContent = t.cancel;
    element("#textDraftConfirm").textContent = t.textDraftConfirm;
    element("#textSizeLabel").textContent = t.textSize;
    textError.textContent = supportsText(textDraftInput.value) ? t.textError : t.textUnsupported;
    element("#colorLabel").textContent = t.color;
    for (const [id, key] of [
      ["paletteLabel", "paletteLabel"], ["paletteCustom", "paletteCustom"],
      ["colorDetailsLabel", "colorDetails"], ["colorHexLabel", "colorHex"],
      ["colorAlphaLabel", "colorAlpha"], ["colorHexHint", "colorHexHint"],
      ["colorRedLabel", "colorRed"], ["colorGreenLabel", "colorGreen"], ["colorBlueLabel", "colorBlue"],
    ] as const) element(`#${id}`).textContent = t[key];
    for (const { key } of drawingPalette) element(`#${key}`).textContent = t[key];
    paintRefresh();
    element("#sizeLabel").textContent = t.width;
    element("#toolLabel").textContent = t.tool;
    element("#pickerSourceLabel").textContent = t.pickerSource;
    element("#pickerComposite").textContent = t.pickerComposite;
    element("#pickerActiveLayer").textContent = t.pickerActiveLayer;
    element("#filledLabel").textContent = t.filled;
    element("#toleranceLabel").textContent = t.tolerance;
    updateHint();
    for (const key of drawingTools) element(`#${key}`).textContent = t[key];
    notice.textContent = studio ? "" : t[currentStatus];
    canvas.setAttribute("aria-label", t.surface);
    const controls = element<HTMLElement>("#viewControls");
    controls.setAttribute("aria-label", t.viewControls);
    element("#zoomLabel").textContent = t.zoom;
    element("#wheelZoomHint").textContent = t.wheelZoomHint;
    element("#spacePanHint").textContent = t.spacePanHint;
    zoom.setAttribute("aria-label", t.zoom);
    for (const key of ["zoomOut", "zoomIn", "panUp", "panLeft", "panRight", "panDown"] as const) {
      const button = element<HTMLButtonElement>(`#${key}`);
      button.setAttribute("aria-label", t[key]);
      button.title = t[key];
    }
    element("#centerView").textContent = t.centerView;
    element("#layersLegend").textContent = t.layers;
    element("#panelPreferencesLabel").textContent = t.panelPreferences;
    element("#showLayersLabel").textContent = t.showLayers;
    element("#showFiltersLabel").textContent = t.showFilters;
    element("#showToolsLabel").textContent = t.showTools;
    element("#showColorsLabel").textContent = t.showColors;
    element("#showHistoryLabel").textContent = t.showHistory;
    for (const [prefix, name] of [["Tools", t.tool], ["Colors", t.color], ["History", t.historyPanel]] as const) {
      element(`#move${prefix}Label`).textContent = name;
      element(`#move${prefix}Up`).setAttribute("aria-label", t.movePanelUp.replace("{name}", name));
      element(`#move${prefix}Down`).setAttribute("aria-label", t.movePanelDown.replace("{name}", name));
    }
    element("#resetPanels").textContent = t.resetPanels;
    element("#panelSizeLabel").textContent = t.panelSize;
    element("#panelCompact").textContent = t.panelCompact;
    element("#panelNormal").textContent = t.panelNormal;
    element("#panelWide").textContent = t.panelWide;
    element("#moveFiltersLabel").textContent = t.filterPanel;
    for (const [prefix, name] of [["Filters", t.filterPanel]] as const) {
      element(`#move${prefix}Up`).setAttribute("aria-label", t.movePanelUp.replace("{name}", name));
      element(`#move${prefix}Down`).setAttribute("aria-label", t.movePanelDown.replace("{name}", name));
    }
    element<HTMLButtonElement>("#addLayer").textContent = t.addLayer;
    editableLayer?.setLabels(editableLabels());
    for (const id of ["layerTransformOpen", "layerTransformTitle"]) element(`#${id}`).textContent = t.layerTransform;
    for (const id of ["layerMergeOpen", "layerMergeTitle", "layerMergeConfirm"]) element(`#${id}`).textContent = t.layerMerge;
    element("#layerMergeHint").textContent = t.layerMergeHint;
    element("#layerMergeCancel").textContent = t.cancel;
    element("#transformDegreesLabel").textContent = t.transformDegrees;
    element("#transformScaleLabel").textContent = t.transformScale;
    element("#transformCenterXLabel").textContent = t.transformCenterX;
    element("#transformCenterYLabel").textContent = t.transformCenterY;
    element("#transformHint").textContent = t.transformHint;
    element("#transformOffsetXLabel").textContent = t.transformOffsetX;
    element("#transformOffsetYLabel").textContent = t.transformOffsetY;
    element("#transformOffsetHint").textContent = t.transformOffsetHint;
    element("#layerTransformCancel").textContent = t.cancel;
    element("#layerTransformConfirm").textContent = t.transformConfirm;
    element("#layerLimitHint").textContent = t.layerLimit;
    element("#filterLegend").textContent = t.filterPanel;
    element("#filterTargetLabel").textContent = t.filterTarget;
    element("#filterTargetLayer").textContent = t.filterTargetLayer;
    element("#filterTargetComposite").textContent = t.filterTargetComposite;
    element("#filterTargetHint").textContent = t.filterCompositeLocked;
    element("#filterPresetLabel").textContent = t.filterPreset;
    element("#filterInvertOption").textContent = t.filterInvert;
    element("#filterGrayscaleOption").textContent = t.filterGrayscale;
    element("#filterSepiaOption").textContent = t.filterSepia;
    element("#filterContrastOption").textContent = t.filterContrast;
    element("#filterVividOption").textContent = t.filterVivid;
    element("#filterPixelateOption").textContent = t.filterPixelate;
    element("#filterBlurOption").textContent = t.filterBlur;
    element("#filterNeonOption").textContent = t.filterNeon;
    element("#filterHistoryLabel").textContent = t.filterHistory;
    element("#filterRemove").textContent = t.filterRemove;
    element("#filterIntensityLabel").textContent = t.filterIntensity;
    element("#filterHint").textContent = t.filterHint;
    element<HTMLButtonElement>("#filterPreview").textContent = t.filterPreview;
    element<HTMLButtonElement>("#filterOriginal").textContent = t.filterOriginal;
    element<HTMLButtonElement>("#filterApply").textContent = t.filterApply;
    filterIntensityOutput.value = `${filterIntensity.value}%`;
    filterIntensityOutput.textContent = filterIntensityOutput.value;
    surface.mode?.setLabels(modeLabels());
    renderLayerControls();
  };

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
  function updateTool() {
    brushCursor.refresh();
    const selected = drawingTools.find((key) => key === tool.value) ?? "pen";
    const canFill = selected === "rectangle" || selected === "ellipse";
    element("#filledControl").hidden = !canFill;
    element("#toleranceControl").hidden = selected !== "fill";
    element("#widthControl").hidden = selected === "fill" || selected === "text" || selected === "picker";
    element("#textControl").hidden = selected !== "text";
    element("#textSizeControl").hidden = selected !== "text";
    element("#pickerSourceControl").hidden = selected !== "picker";
    if (selected === "picker") return;
    if (selected === "text") return;
    const state = editorControls.getState();
    const common = { layerId: engine.getActiveLayer(), color: state.color };
    const { sizePx, tolerance: fillTolerance, filled: shapeFilled } = state.settings;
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
  function handlePick(at: EditorActionPoint) {
    editorControls.setColor(engine.sampleColor(at, pickerSource.value === "activeLayer" ? "activeLayer" : "composite"));
    editorControls.returnFromPicker();
  }
  function makeTextOperation(at: EditorActionPoint, text: string) {
    return DrawingOperation.safeParse({
      formatVersion: 1,
      drawingId,
      opId: OperationId.parse(crypto.randomUUID()),
      baseRevision: engine.getDocumentMeta().revision,
      kind: "text",
      payload: {
        layerId: engine.getActiveLayer(),
        text,
        color: editorControls.getState().color,
        sizePx: editorControls.getState().settings.textSizePx,
        font: "default",
        at,
      },
    });
  }
  function handleText(at: EditorActionPoint) {
    textError.hidden = true;
    return textDraft.open(at, caption.value);
  }
  updateTool();
  updateHint();

  function displayLayerName(name: string) {
    const generatedName = /^(?:Lager|Layer) ([1-9]\d*)$/.exec(name);
    return generatedName ? drawingMessages[locale].layerName.replace("{index}", generatedName[1] ?? "") : name;
  }

  let layerPanelSignature = "";
  function currentLayerPanelSignature() {
    return JSON.stringify([engine.getActiveLayer(), engine.getDocumentMeta().orderedLayers]);
  }
  function renderLayerControls(statusMessage?: string, focusLayerId?: string, focusControl?: string) {
    layerPanelSignature = currentLayerPanelSignature();
    refreshEditableLayer();
    const t = drawingMessages[locale];
    mergeControls.refresh();
    const meta = engine.getDocumentMeta();
    const active = meta.orderedLayers.find((layer) => layer.id === engine.getActiveLayer());
    transformOpen.disabled = meta.engineVersion !== "0.11.0" && meta.engineVersion !== "0.12.0" && meta.engineVersion !== "0.13.0" && meta.engineVersion !== "0.14.0" && meta.engineVersion !== "0.15.0" && meta.engineVersion !== DRAWING_ENGINE_VERSION || !active || active.locked || !active.visible;
    const expanded = new Set(Array.from(document.querySelectorAll<HTMLElement>("#layerList .layer-options[aria-expanded=true]"),
      button => button.dataset.layerId));
    renderLayerPanel({
      layers: panelLayers(),
      activeLayerId: engine.getActiveLayer(),
      labels: t,
      blend: {
        available: engine.getDocumentMeta().engineVersion === "0.6.0" || engine.getDocumentMeta().engineVersion === "0.7.0" || engine.getDocumentMeta().engineVersion === "0.8.0" || engine.getDocumentMeta().engineVersion === "0.9.0" || engine.getDocumentMeta().engineVersion === "0.10.0" || engine.getDocumentMeta().engineVersion === "0.11.0" || engine.getDocumentMeta().engineVersion === "0.12.0" || engine.getDocumentMeta().engineVersion === "0.13.0" || engine.getDocumentMeta().engineVersion === DRAWING_ENGINE_VERSION,
        labels: {
          label: t.blend, forLayer: t.blendForLayer, normal: t.blendNormal,
          multiply: t.blendMultiply, screen: t.blendScreen, overlay: t.blendOverlay,
        },
      },
      list: element("#layerList"),
      addLayer: element("#addLayer"),
      limitHint: element("#layerLimitHint"),
      status: element("#layerStatus"),
      displayName: displayLayerName,
      onSelect(id) {
        if (!canEditLayer(id)) return;
        if (filterSession.getTarget() !== undefined) resetFilterPreview("stale");
        if (engine.selectLayer(LayerId.parse(id)).ok) {
          updateTool();
          renderLayerControls();
        } else renderLayerControls(t.layerActionFailed);
      },
      onVisibility(id, visible) {
        if (!canEditLayer(id)) return;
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
      onAction(kind, payload, layerId, control, failureControl) {
        if (!canEditLayer(layerId)) return;
        if (kind === "layerDuplicate") {
          const newLayerId = LayerId.parse(crypto.randomUUID());
          if (commitLayerOperation(kind, { ...payload, newLayerId }, layerId, control, failureControl)) {
            engine.selectLayer(newLayerId);
            updateTool();
            renderLayerControls(undefined, newLayerId, "select");
          }
        } else if (kind === "layerRemove") {
          if (commitLayerOperation(kind, payload, layerId, control, failureControl))
            renderLayerControls(undefined, engine.getActiveLayer(), "select");
        } else commitLayerOperation(kind, payload, layerId, control, failureControl);
      },
    }, statusMessage, focusLayerId, focusControl);
    if (studioLayout) {
      for (const row of document.querySelectorAll<HTMLLIElement>("#layerList li")) {
        const selection = row.querySelector<HTMLInputElement>('input[type="radio"]');
        const actions = row.querySelector<HTMLElement>(".layer-actions");
        if (!selection || !actions) continue;
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "layer-options";
        toggle.dataset.layerId = selection.dataset.layerId;
        toggle.title = `${studioBar[locale].settings} · ${selection.parentElement?.querySelector("span")?.textContent}`;
        toggle.setAttribute("aria-label", toggle.title);
        toggle.textContent = "•••";
        toggle.ariaExpanded = String(expanded.has(selection.dataset.layerId) || actions.contains(document.activeElement));
        toggle.onclick = () => { toggle.ariaExpanded = String(toggle.ariaExpanded !== "true"); };
        row.insertBefore(toggle, actions);
      }
    }
    renderFilterControls();
  }
  function commitLayerOperation(
    kind: LayerPanelAction | "layerTransform" | "layerMerge",
    payload: object,
    layerId: string,
    control: string,
    failureControl = control,
  ) {
    if (!canEditLayer(layerId)) return false;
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
      return true;
    } else if (kind === "layerRename") {
      element("#layerStatus").textContent = drawingMessages[locale].layerActionFailed;
      [...element<HTMLUListElement>("#layerList").querySelectorAll<HTMLInputElement>('input[data-layer-control="rename"]')]
        .find((input) => input.dataset.layerId === layerId)
        ?.focus();
    } else renderLayerControls(drawingMessages[locale].layerActionFailed, layerId, failureControl);
    return false;
  }

  function createLayer() {
    const documentState = engine.getDocumentMeta();
    if (documentState.orderedLayers.length >= MAX_DRAWING_LAYERS) {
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
  }
  element<HTMLButtonElement>("#addLayer").onclick = createLayer;
  editableLayer = bindEditableLayer({
    container: element("#editableLayerNotice"), status: element("#editableLayerStatus"),
    action: element("#editableLayerAction"), labels: editableLabels(),
    getLayers: panelLayers, getActiveId: () => engine.getActiveLayer(),
    onSelect(id) {
      if (engine.selectLayer(LayerId.parse(id)).ok) { updateTool(); renderLayerControls(); canvas.focus(); }
    },
    onCreate() {
      createLayer();
      if (editableLayer?.getState().kind === "ready") canvas.focus();
    },
  });
  canvas.addEventListener("pointerdown", (event) => {
    if ((game && (game.failed || !canClearLayer())) ||
      (surface.mode?.getMode() !== "advanced" && editableLayer?.getState().kind !== "ready")) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true, signal: cursorEvents.signal });
  canvas.addEventListener("pointerdown", () => {
    if (canSave && engine.getLocalInputDraft()) navigation.markDirty();
  }, { signal: cursorEvents.signal });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(name, () => {
      queueMicrotask(() => {
        if (!canSave) return;
        if (engine.getLocalInputDraft()) return;
        if (checkpointAttempted) queueSave();
        else if (!running && ["notice", "restored", "saved"].includes(currentStatus)) navigation.markClean();
      });
    }, { signal: cursorEvents.signal });
  }
  const checkpointTimer = canSave && strokeOwner ? window.setInterval(checkpointStroke, 5000) : undefined;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") checkpointStroke();
  }, { signal: cursorEvents.signal });
  renderLayerControls();

  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0 || tool.value === "picker") return;
      if (filterSession.getTarget() !== undefined) {
        resetFilterPreview("stale");
        renderFilterControls();
      }
    },
    { capture: true },
  );

  // An active stroke locks the engine's tool. Retry any concurrent control change after release.
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, updateTool);

  function handleOperation(op: DrawingOperation) {
    // A clipboard selection refers to source pixels. Discard it when those may change.
    if (copiedSelection && !(op.kind === "selectionTransform" && op.payload.mode === "copy")) {
      copiedSelection = undefined;
      element<HTMLButtonElement>("#selectionPaste").disabled = true;
    }
    if (op.kind !== "filterRemove") filterRemovalMessage = undefined;
    navigation?.markDirty();
    readonlyView?.refresh();
    operations.push(op);
    gameHistory?.record(op);
    if (game && op.kind === "layerCreate") game.grantLayer(op.payload.id);
    if (game && op.kind === "layerDuplicate") game.grantLayer(op.payload.newLayerId);
    if (game && op.kind === "selectionTransform" && op.payload.mode === "copy" && op.payload.newLayerId)
      game.grantLayer(op.payload.newLayerId);
    if (game && op.kind === "layerRemove") game.removeLayer(op.payload.layerId);
    if (game && op.kind === "layerMerge") game.removeLayer(op.payload.layerId);
    scheduleProjectSave();
    notice.dataset.revision = String(engine.getDocumentMeta().revision);
    if (op.kind === "filterApply") resetFilterPreview("applied", false, false);
    else if (filterSession.getTarget() !== undefined) resetFilterPreview("stale", false, false);
    else if (op.kind === "undo" || op.kind === "redo") filterSession.setMessage("ready");
  }

  function handleHistoryChange(history: EditorDocumentHistory, op: DrawingOperation) {
    if (game && gameHistory) {
      game.save(operations.slice(gameSavedThrough));
      gameSavedThrough = operations.length;
      session.surface.setAvailability(gameHistory);
    } else queueSave();
    clear.disabled = game ? !canClearLayer() : !history.canUndo;
    refreshEditableLayer();
    if (
      op.kind === "layerCreate" ||
      op.kind === "layerDuplicate" ||
      op.kind === "selectionTransform" ||
      op.kind === "layerRemove" ||
      op.kind === "layerVisibility" ||
      op.kind === "layerLock" ||
      op.kind === "layerOpacity" ||
      op.kind === "layerBlend" ||
      op.kind === "layerMerge" ||
      op.kind === "layerReorder" ||
      op.kind === "layerRename" ||
      ((op.kind === "undo" || op.kind === "redo") && layerPanelSignature !== currentLayerPanelSignature())
    ) {
      updateTool();
      renderLayerControls();
    }
    renderFilterControls();
  }
  clear.onclick = () => { if (!game || canClearLayer()) clearDialog.showModal(); };
  const openReadonly = element<HTMLButtonElement>("#openReadonly");
  openReadonly.onclick = () => {
    if (readonlyDialog.open) return;
    readonlyView?.destroy();
    element("#readonlyContent").append(readonlyCanvas);
    readonlyView = bindReadonlyCanvas(readonlyCanvas, engine);
    readonlyDialog.showModal();
  };
  element<HTMLButtonElement>("#closeReadonly").onclick = () => readonlyDialog.close();
  readonlyDialog.addEventListener("close", () => {
    if (readonlyDialog.open) return;
    readonlyView?.destroy();
    readonlyView = undefined;
    readonlyCanvas.remove();
    openReadonly.focus({ preventScroll: true });
  });
  element("#cancel").onclick = () => clearDialog.close();
  element("#confirmClear").onclick = () => {
    clearDialog.close();
    if ((!game || canClearLayer()) && engine.clear().ok) view.refresh();
  };
  exportPng.onclick = async () => {
    exportPng.disabled = true;
    exportPngStatus.textContent = "";
    try {
      const result = await (studio ? studio.exportPNG() : engine.exportPNG());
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
    shouldIgnore: () => Boolean(colorDialog?.open) || clearDialog.open || readonlyDialog.open || transformDialog.open || element<HTMLDialogElement>("#layerMergeDialog").open || element<HTMLDialogElement>("#textDraftDialog").open || Boolean(newDialog?.open) || Boolean(studio && element<HTMLDialogElement>("#replaceProjectDialog").open),
    selectTool: (selected) => { document.querySelector<HTMLButtonElement>(`[data-paint-tool="${selected}"]`)?.click(); },
    action: (action) => {
      if (action === "selection") document.querySelector<HTMLButtonElement>('[data-paint-tool="selection"]')?.click();
      else if (action === "layers") layerToggle.click();
      else { element<HTMLButtonElement>("#paintZoom").click(); canvas.focus({ preventScroll: true }); }
    },
    undo: () => undo.click(),
    redo: () => redo.click(),
    adjustSize: (direction) => {
      const next = Math.max(Number(size.min), Math.min(Number(size.max), size.valueAsNumber + direction));
      if (next === size.valueAsNumber) return;
      size.value = String(next);
      size.dispatchEvent(new Event("input", { bubbles: true }));
    },
  });
  function destroy() {
      if (selectionFrame !== undefined) cancelAnimationFrame(selectionFrame);
      engine.cancelSelectionPreview();
      selection.destroy();
      paintEvents.abort();
      cleanupGame();
      stopProjectSave();
      window.removeEventListener("pagehide", onPageHide);
      navigation?.destroy();
      fullscreen.destroy();
      pan.destroy();
      touchViewport.destroy();
      cursorEvents.abort();
      brushCursor.destroy();
      shortcuts.destroy();
      session.destroy();
      textDraft.destroy();
      transformControls.destroy();
      mergeControls.destroy();
      readonlyView?.destroy();
      filterControls.destroy();
      filterTargetControls.destroy();
      filterRemoval.destroy();
      panelPreferences.destroy();
      panelOrder.destroy();
      panelSize.destroy();
      editableLayer?.destroy();
      externalInputGuard.destroy();
      if (checkpointTimer !== undefined) window.clearInterval(checkpointTimer);
      strokeOwner?.release();
  }
  function onPageHide(e: PageTransitionEvent) { if (!e.persisted) destroy(); }
  window.addEventListener("pagehide", onPageHide);
  return destroy;
}
if (document.body.dataset.gameEditor === "true") {
  try {
    const game = await connectGameEditor();
    drawingId = game.id;
    element(".paper").style.aspectRatio = `${game.initial.width} / ${game.initial.height}`;
    element(".paper").style.maxWidth = `${65 * game.initial.width / game.initial.height}vh`;
    mount({ initial: game.initial, engine: game.engine, operations: game.operations }, false, undefined, undefined, game);
  } catch {
    element("#unavailable").textContent = document.body.dataset.failed ?? "";
  }
} else if (document.body.dataset.studio === "true") {
  const main = element("main");
  const template = main.cloneNode(true) as HTMLElement;
  const templateLocale = locale;
  let dispose: (() => void) | undefined;
  function showStudio(draft: Draft) {
    dispose?.();
    const replacement = template.cloneNode(true) as HTMLElement;
    element("main").replaceWith(replacement);
    rebindElements();
    drawingId = draft.initial.drawingId;
    element(".paper").style.aspectRatio = `${draft.initial.width} / ${draft.initial.height}`;
    element(".paper").style.maxWidth = `${65 * draft.initial.width / draft.initial.height}vh`;
    const studio = { initial: draft.initial, engine: draft.engine, exportPNG: () => draft.engine.exportPNG() };
    dispose = mount(draft, false, studio, showStudio);
    if (locale !== templateLocale) {
      locale = templateLocale;
      element<HTMLButtonElement>("#language").click();
    }
    element<HTMLButtonElement>("#language").focus();
    element("#projectStatus").textContent = studioMessages[locale].projectOpened;
  }
  const query = new URLSearchParams(window.location.search);
  const dimensions = parseStudioSize(query.get("width") ?? "", query.get("height") ?? "") ?? { width: 1920, height: 1080 };
  element(".paper").style.aspectRatio = `${dimensions.width} / ${dimensions.height}`;
  element(".paper").style.maxWidth = `${65 * dimensions.width / dimensions.height}vh`;
  const active = activeStudio();
  let restored: Draft | undefined;
  let restoreFailed = false;
  if (active) {
    try {
      const loaded = await createStudioProjectStore().load(DrawingId.parse(active));
      restored = { initial: loaded.initial, engine: loaded.engine, operations: loaded.operations, projectInfo: loaded.info };
    } catch { restoreFailed = true; }
  }
  const studio = restored
    ? { initial: restored.initial, engine: restored.engine, exportPNG: () => restored.engine.exportPNG() }
    : createStudioDocument({ ...dimensions, layerName: drawingMessages[locale].layerName.replace("{index}", "1") });
  drawingId = studio.initial.drawingId;
  element(".paper").style.aspectRatio = `${studio.initial.width} / ${studio.initial.height}`;
  element(".paper").style.maxWidth = `${65 * studio.initial.width / studio.initial.height}vh`;
  dispose = mount(restored ?? { initial: studio.initial, engine: studio.engine, operations: [] }, false, studio, showStudio);
  if (restoreFailed) element("#projectStatus").textContent = studioMessages[locale].projectError;
} else {
  let draft: Draft | null = null;
  let canSave = true;
  strokeOwner = await acquireStrokeOwner(scope, drawingId);
  try {
    draft = strokeOwner
      ? await adoptPenJournalCheckpoint(scope, drawingId, strokeOwner.id)
      : await loadPenJournal(scope, drawingId);
  } catch {
    // Protect unreadable data. Let the user keep drawing in memory.
    canSave = false;
  }
  const guest = draft ?? newDocument();
  if (document.body.dataset.studioLayout === "true") {
    element(".paper").style.aspectRatio = `${guest.initial.width} / ${guest.initial.height}`;
    element(".paper").style.maxWidth = `${65 * guest.initial.width / guest.initial.height}vh`;
  }
  mount(guest, canSave);
}
