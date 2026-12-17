import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Locale, PhaseClock } from "@jackbox/types";
import { paintShortcutKeys, paintShortcutTitle } from "@jackbox/drawing-ui/shortcuts";
import { drawingMessages, drawingPalette, drawingTools, heartbeatMessages, studioMessages } from "../../../modules/localization/index.ts";

const engine = import.meta.resolve("@jackbox/drawing-engine");
const drawingUiSelection = import.meta.resolve("@jackbox/drawing-ui/selection");
const drawingUiMode = import.meta.resolve("@jackbox/drawing-ui/mode");
const drawingUiShortcuts = import.meta.resolve("@jackbox/drawing-ui/shortcuts");
const drawingUiHistory = import.meta.resolve("@jackbox/drawing-ui/history");
const drawingUiTools = import.meta.resolve("@jackbox/drawing-ui/tools");
const drawingUiViewport = import.meta.resolve("@jackbox/drawing-ui/viewport");
const drawingUiTouchViewport = import.meta.resolve("@jackbox/drawing-ui/touch-viewport");
const drawingUiBrushCursor = import.meta.resolve("@jackbox/drawing-ui/brush-cursor");
const drawingUiFilterSession = import.meta.resolve("@jackbox/drawing-ui/filter-session");
const drawingUiFilterRemoval = import.meta.resolve("@jackbox/drawing-ui/filter-removal");
const drawingUiPanelPreferences = import.meta.resolve("@jackbox/drawing-ui/panel-preferences");
const drawingUiEditableLayer = import.meta.resolve("@jackbox/drawing-ui/editable-layer");
const drawingUiExternalInputGuard = import.meta.resolve("@jackbox/drawing-ui/external-input-guard");
const drawingUiPanelOrder = import.meta.resolve("@jackbox/drawing-ui/panel-order");
const drawingUiPanelSize = import.meta.resolve("@jackbox/drawing-ui/panel-size");
const drawingUiPanelLayout = import.meta.resolve("@jackbox/drawing-ui/panel-layout");
const drawingUiReadonly = import.meta.resolve("@jackbox/drawing-ui/readonly");
const drawingUiColor = import.meta.resolve("@jackbox/drawing-ui/color");
const drawingUiToolSettings = import.meta.resolve("@jackbox/drawing-ui/tool-settings");
const drawingUiToolActions = import.meta.resolve("@jackbox/drawing-ui/tool-actions");
const drawingUiTextDraft = import.meta.resolve("@jackbox/drawing-ui/text-draft");
const drawingUiLayerTransform = import.meta.resolve("@jackbox/drawing-ui/layer-transform-controls");
const drawingUiLayerMerge = import.meta.resolve("@jackbox/drawing-ui/layer-merge-controls");
const drawingUiFilterTarget = import.meta.resolve("@jackbox/drawing-ui/filter-target");
const drawingUiLayerPanel = import.meta.resolve("@jackbox/drawing-ui/layer-panel");
const drawingUiFilterPanel = import.meta.resolve("@jackbox/drawing-ui/filter-panel");
const drawingUiControls = import.meta.resolve("@jackbox/drawing-ui/controls");
const drawingUiSurface = import.meta.resolve("@jackbox/drawing-ui/surface");
const drawingUiDocument = import.meta.resolve("@jackbox/drawing-ui/document");
const drawingUiSession = import.meta.resolve("@jackbox/drawing-ui/session");
const types = import.meta.resolve("@jackbox/types/drawing");
const zod = pathToFileURL(createRequire(types).resolve("zod"));
const modules = new Map([
  ["/account-page-client.js", new URL("./account-page-client.js", import.meta.url)],
  ["/account-http-client.js", new URL("./account-http-client.js", import.meta.url)],
  ["/account-panel.js", new URL("./account-panel.js", import.meta.url)],
  ["/account-history-panel.js", new URL("./account-history-panel.js", import.meta.url)],
  ["/account-security-panel.js", new URL("./account-security-panel.js", import.meta.url)],
  ["/account-flow.js", new URL("./account-flow.js", import.meta.url)],
  ["/profile-panel.js", new URL("./profile-panel.js", import.meta.url)],
  ["/profile-flow.js", new URL("./profile-flow.js", import.meta.url)],
  ["/types/index.js", new URL("index.js", types)],
  ["/types/platform.js", new URL("platform.js", types)],
  ["/types/game.js", new URL("game.js", types)],
  ["/types/transport.js", new URL("transport.js", types)],
  ["/local-invites.js", new URL("./local-invites.js", import.meta.url)],
  ["/local-game-drawing.js", new URL("./local-game-drawing.js", import.meta.url)],
  ["/local-live-view.js", new URL("./local-live-view.js", import.meta.url)],
  ["/exhibit-view.js", new URL("./exhibit-view.js", import.meta.url)],
  ["/local-heartbeat.js", new URL("./local-heartbeat.js", import.meta.url)],
  ["/game-sound.js", new URL("./game-sound.js", import.meta.url)],
  ["/game-sound-controls.js", new URL("./game-sound-controls.js", import.meta.url)],
  ["/studio/index.js", new URL(import.meta.resolve("@jackbox/drawing-studio"))],
  ["/studio/project-format.js", new URL("./project-format.js", import.meta.resolve("@jackbox/drawing-studio"))],
  ["/studio/project-store.js", new URL("./project-store.js", import.meta.resolve("@jackbox/drawing-studio"))],
  ["/studio-size.js", new URL("./studio-size.js", import.meta.url)],
  ["/studio-navigation.js", new URL("./studio-navigation.js", import.meta.url)],
  ["/stroke-owner.js", new URL("./stroke-owner.js", import.meta.url)],
  ["/fullscreen.js", new URL("./fullscreen.js", import.meta.url)],
  ["/playground.js", new URL("./playground.js", import.meta.url)],
  ["/modules/localization/index.js", new URL("../../../modules/localization/index.js", import.meta.url)],
  ["/engine/index.js", new URL(engine)],
  ["/drawing-ui/selection.js", new URL(drawingUiSelection)],
  ["/drawing-ui/mode.js", new URL(drawingUiMode)],
  ["/drawing-ui/shortcuts.js", new URL(drawingUiShortcuts)],
  ["/drawing-ui/history.js", new URL(drawingUiHistory)],
  ["/drawing-ui/tools.js", new URL(drawingUiTools)],
  ["/drawing-ui/viewport.js", new URL(drawingUiViewport)],
  ["/drawing-ui/touch-viewport.js", new URL(drawingUiTouchViewport)],
  ["/drawing-ui/brush-cursor.js", new URL(drawingUiBrushCursor)],
  ["/drawing-ui/filter-session.js", new URL(drawingUiFilterSession)],
  ["/drawing-ui/filter-removal.js", new URL(drawingUiFilterRemoval)],
  ["/drawing-ui/panel-preferences.js", new URL(drawingUiPanelPreferences)],
  ["/drawing-ui/editable-layer.js", new URL(drawingUiEditableLayer)],
  ["/drawing-ui/external-input-guard.js", new URL(drawingUiExternalInputGuard)],
  ["/drawing-ui/panel-order.js", new URL(drawingUiPanelOrder)],
  ["/drawing-ui/panel-size.js", new URL(drawingUiPanelSize)],
  ["/drawing-ui/panel-layout.js", new URL(drawingUiPanelLayout)],
  ["/drawing-ui/canvas-pan.js", new URL("./canvas-pan.js", drawingUiViewport)],
  ["/drawing-ui/readonly.js", new URL(drawingUiReadonly)],
  ["/drawing-ui/color.js", new URL(drawingUiColor)],
  ["/drawing-ui/tool-settings.js", new URL(drawingUiToolSettings)],
  ["/drawing-ui/tool-actions.js", new URL(drawingUiToolActions)],
  ["/drawing-ui/text-draft.js", new URL(drawingUiTextDraft)],
  ["/drawing-ui/layer-transform-controls.js", new URL(drawingUiLayerTransform)],
  ["/drawing-ui/layer-merge-controls.js", new URL(drawingUiLayerMerge)],
  ["/drawing-ui/filter-target.js", new URL(drawingUiFilterTarget)],
  ["/drawing-ui/layer-panel.js", new URL(drawingUiLayerPanel)],
  ["/drawing-ui/filter-panel.js", new URL(drawingUiFilterPanel)],
  ["/drawing-ui/controls.js", new URL(drawingUiControls)],
  ["/drawing-ui/editor-color.js", new URL("./editor-color.js", drawingUiControls)],
  ["/drawing-ui/editor-tools.js", new URL("./editor-tools.js", drawingUiControls)],
  ["/drawing-ui/surface.js", new URL(drawingUiSurface)],
  ["/drawing-ui/document.js", new URL(drawingUiDocument)],
  ["/drawing-ui/session.js", new URL(drawingUiSession)],
  ["/drawing-ui/editor-document.js", new URL("./editor-document.js", drawingUiSession)],
  ["/drawing-ui/editor-surface.js", new URL("./editor-surface.js", drawingUiSession)],
  ["/drawing-ui/editor-controls.js", new URL("./editor-controls.js", drawingUiSession)],
  ["/drawing-ui/editor-history.js", new URL("./editor-history.js", drawingUiSurface)],
  ["/drawing-ui/editor-mode.js", new URL("./editor-mode.js", drawingUiSurface)],
  ["/drawing-ui/editor-viewport.js", new URL("./editor-viewport.js", drawingUiSurface)],
  ["/engine/storage/journal.js", new URL(import.meta.resolve("@jackbox/drawing-engine/journal"))],
  ["/engine/storage/viewer.js", new URL("storage/viewer.js", engine)],
  ["/engine/storage/journal-budget.js", new URL("./journal-budget.js", import.meta.resolve("@jackbox/drawing-engine/journal"))],
  ["/engine/input/canvas.js", new URL("input/canvas.js", engine)],
  ["/engine/tools/shapes/render.js", new URL("tools/shapes/render.js", engine)],
  ["/engine/tools/fill/flood.js", new URL("tools/fill/flood.js", engine)],
  ["/engine/tools/text/render.js", new URL("tools/text/render.js", engine)],
  ["/engine/tools/text/font.js", new URL("tools/text/font.js", engine)],
  ["/engine/raster.js", new URL("raster.js", engine)],
  ["/engine/selection-transform.js", new URL("selection-transform.js", engine)],
  ["/engine/layer-transform.js", new URL("layer-transform.js", engine)],
  ["/engine/filters/invert.js", new URL("filters/invert.js", engine)],
  ["/engine/filters/pixelate.js", new URL("filters/pixelate.js", engine)],
  ["/engine/filters/blur.js", new URL("filters/blur.js", engine)],
  ["/engine/filters/neon.js", new URL("filters/neon.js", engine)],
  ["/engine/filters/uniform-blend.js", new URL("filters/uniform-blend.js", engine)],
  ["/types/drawing.js", new URL(types)],
  ["/types/primitives.js", new URL("primitives.js", types)],
]);

// Keep preview assets local. Do not expose the workspace as a static directory.
export function previewModule(path: string) {
  if (/^\/zod\/(index|v4\/(classic|core|locales)\/[\w-]+)\.js$/.test(path))
    return new URL(path.slice(5), zod);
  return modules.get(path);
}

const paintIcons: Record<string, string> = {
  pen: '<path d="m4 16 12-12 4 4L8 20l-5 1z M13 7l4 4"/>',
  brush: '<path d="M10 14 19 3l2 2-9 11 M10 14c-4-1-5 3-7 6 5 1 9-1 9-4z"/>',
  eraser: '<path d="m3 14 10-11 8 8-9 10H9z M8 9l8 8 M12 21h9"/>',
  line: '<path d="m4 20 16-16"/>',
  rectangle: '<rect x="3" y="5" width="18" height="14" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  fill: '<path d="m4 11 8-8 8 8-8 8z M7 5l8 8 M20 15c-3 4-3 6 0 6s3-2 0-6"/>',
  text: '<path d="M4 6V4h16v2 M12 4v16 M8 20h8"/>',
  picker: '<path d="m4 20 3-6 10-10 3 3-10 10z M14 7l4 4 M17 4l3-2 2 2-2 3"/>',
  selection: '<rect x="3" y="3" width="18" height="18" stroke-dasharray="3 3"/>',
  zoom: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6 M7 10h6 M10 7v6"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5"/>',
};

function paintIcon(key: string) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paintIcons[key] ?? ""}</svg>`;
}

export function drawingPage(locale: Locale, styles: string, nonce: string, studio = false, game = false) {
  const title = studio || game ? studioMessages[locale].title : drawingMessages[locale].title;
  const t = drawingMessages[locale];
  return `<!doctype html><html lang="${locale}"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title}</title><style nonce="${nonce}">${styles}</style>
 <script type="importmap" nonce="${nonce}">{"imports":{"@jackbox/drawing-studio":"/studio/index.js","@jackbox/drawing-engine/journal":"/engine/storage/journal.js","@jackbox/drawing-engine":"/engine/index.js","@jackbox/drawing-ui/selection":"/drawing-ui/selection.js","@jackbox/drawing-ui/mode":"/drawing-ui/mode.js","@jackbox/drawing-ui/shortcuts":"/drawing-ui/shortcuts.js","@jackbox/drawing-ui/history":"/drawing-ui/history.js","@jackbox/drawing-ui/tools":"/drawing-ui/tools.js","@jackbox/drawing-ui/brush-cursor":"/drawing-ui/brush-cursor.js","@jackbox/drawing-ui/panel-order":"/drawing-ui/panel-order.js","@jackbox/drawing-ui/panel-layout":"/drawing-ui/panel-layout.js","@jackbox/drawing-ui/panel-size":"/drawing-ui/panel-size.js","@jackbox/drawing-ui/external-input-guard":"/drawing-ui/external-input-guard.js","@jackbox/drawing-ui/editable-layer":"/drawing-ui/editable-layer.js","@jackbox/drawing-ui/panel-preferences":"/drawing-ui/panel-preferences.js","@jackbox/drawing-ui/filter-removal":"/drawing-ui/filter-removal.js","@jackbox/drawing-ui/viewport":"/drawing-ui/viewport.js","@jackbox/drawing-ui/touch-viewport":"/drawing-ui/touch-viewport.js","@jackbox/drawing-ui/canvas-pan":"/drawing-ui/canvas-pan.js","@jackbox/drawing-ui/readonly":"/drawing-ui/readonly.js","@jackbox/drawing-ui/color":"/drawing-ui/color.js","@jackbox/drawing-ui/tool-settings":"/drawing-ui/tool-settings.js","@jackbox/drawing-ui/tool-actions":"/drawing-ui/tool-actions.js","@jackbox/drawing-ui/text-draft":"/drawing-ui/text-draft.js","@jackbox/drawing-ui/layer-transform-controls":"/drawing-ui/layer-transform-controls.js","@jackbox/drawing-ui/layer-merge-controls":"/drawing-ui/layer-merge-controls.js","@jackbox/drawing-ui/filter-target":"/drawing-ui/filter-target.js","@jackbox/drawing-ui/layer-panel":"/drawing-ui/layer-panel.js","@jackbox/drawing-ui/filter-session":"/drawing-ui/filter-session.js","@jackbox/drawing-ui/filter-panel":"/drawing-ui/filter-panel.js","@jackbox/drawing-ui/controls":"/drawing-ui/controls.js","@jackbox/drawing-ui/surface":"/drawing-ui/surface.js","@jackbox/drawing-ui/document":"/drawing-ui/document.js","@jackbox/drawing-ui/session":"/drawing-ui/session.js","@jackbox/types/drawing":"/types/drawing.js","zod":"/zod/index.js"}}</script>
 <script type="module" src="/playground.js"></script>
 </head><body data-studio="${studio}" data-studio-layout="true">
 <main class="studio">
 ${studio ? '<div class="studio-heading">' : ""}
 <header><a id="back" href="/${locale === "en" ? "?lang=en" : ""}">${t.back}</a>
 <h1>${title}</h1>
 <button class="locale" id="language" lang="${locale === "sv" ? "en" : "sv"}" disabled>${t.language}</button></header>
 ${studio ? `<div class="project-bar"><button id="newDrawing" type="button">${studioMessages[locale].newDrawing}</button>
 <button id="saveProject" type="button">${studioMessages[locale].saveProject}</button>
 <button id="openProject" type="button">${studioMessages[locale].openProject}</button>
 <input id="projectFile" type="file" accept=".jbdraw,application/octet-stream" hidden>
 <button id="listProjects" type="button">${studioMessages[locale].projectList}</button>
 </div></div>
 <div class="project-info"><p id="studioIntro">${studioMessages[locale].intro}</p>
 <p id="projectStatus" role="status" aria-live="polite"></p></div>
 <section id="projectListPanel" hidden><h2 id="projectListTitle">${studioMessages[locale].projectList}</h2>
 <ul id="projectListItems"></ul><button id="closeProjectList" type="button">${studioMessages[locale].cancelNew}</button></section>
 <dialog id="replaceProjectDialog" aria-labelledby="replaceProjectQuestion">
 <h2 id="replaceProjectQuestion">${studioMessages[locale].replaceQuestion}</h2>
 <p id="replaceProjectWarning">${studioMessages[locale].replaceWarning}</p>
 <div class="actions"><button id="cancelProject" type="button" autofocus>${studioMessages[locale].cancelNew}</button>
 <button id="confirmProject" type="button">${studioMessages[locale].replaceConfirm}</button></div></dialog>
 <dialog id="newDrawingDialog" aria-labelledby="newQuestion" aria-describedby="newWarning"><div class="dialog-fields">
 <h2 id="newQuestion">${studioMessages[locale].newQuestion}</h2>
 <p id="newWarning">${studioMessages[locale].newWarning}</p>
 <label><span id="studioWidthLabel">${studioMessages[locale].width}</span><input id="studioWidth" type="number" min="1" max="4096" step="1" aria-describedby="studioSizeError" required></label>
 <label><span id="studioHeightLabel">${studioMessages[locale].height}</span><input id="studioHeight" type="number" min="1" max="4096" step="1" aria-describedby="studioSizeError" required></label>
 <p id="studioSizeError" role="alert" hidden>${studioMessages[locale].sizeError}</p>
 <div class="actions"><button id="cancelNew" type="button" autofocus>${studioMessages[locale].cancelNew}</button>
 <button id="confirmNew" type="button">${studioMessages[locale].confirmNew}</button></div></div></dialog>` : ""}
 <p id="unavailable" role="status">${t.unavailable}</p>
 <section id="workspace" hidden>
 <div class="studio-quick">
 <label class="dock-toggle"><span id="showLayersLabel">${t.showLayers}</span><input id="showLayers" type="checkbox" aria-controls="paintLayerDock" checked></label>
 <details id="quickFilters"><summary>${t.showFilters}</summary>
 <div class="filter-menu"><div id="quickChoices"></div>
 <details id="filterOptions"><summary>${t.filterPanel}</summary></details></div></details>
 <span id="quickStatus" role="status"></span>
 </div>
 <div class="editor-mode" hidden>
 <button id="modeSwitch" type="button" aria-controls="advancedPanels">${t.modeAdvanced}</button>
 <p id="modeStatus" role="status" aria-live="polite">${t.modeSimpleActive}</p>
 </div>
 <div class="paint-ribbon" role="toolbar" aria-label="${t.tool}">
 <div id="paintTools" class="paint-tools">
${([...drawingTools, "selection"] as const).map(key => `<button type="button" data-paint-tool="${key}" aria-label="${t[key]}" aria-keyshortcuts="${paintShortcutKeys[key]}" title="${paintShortcutTitle(t[key], key)}" aria-pressed="false">${paintIcon(key)}</button>`).join("")}
 <button id="paintZoom" type="button" aria-label="${t.zoom}" aria-keyshortcuts="${paintShortcutKeys.zoom}" title="${paintShortcutTitle(t.zoom, "zoom")}">${paintIcon("zoom")}</button>
 </div>
 <div id="paintPalette" class="paint-palette" role="group" aria-label="${t.color}">
 ${drawingPalette.map(({key,value}) => `<button type="button" data-paint-color="${value}" aria-label="${t[key]}" title="${t[key]}" aria-pressed="false"></button>`).join("")}
 <label class="custom-swatch" title="${t.customColor}">＋<input id="paintCustomColor" type="color" aria-label="${t.customColor}" value="#30204b"></label>
 </div>
 <button id="paintLayers" type="button" aria-label="${t.layers}" aria-keyshortcuts="${paintShortcutKeys.layers}" title="${paintShortcutTitle(t.layers, "layers")}" aria-controls="paintLayerDock" aria-expanded="true">${paintIcon("layers")}<span>${t.layers}</span></button>
 </div>
 <div class="paint-stage">
 <div id="paintBrushControls" class="paint-brush-controls">
 <label><span id="paintSizeLabel">${t.brushSize}</span><input id="paintSize" type="range" min="1" max="100" value="16"><output id="paintSizeOutput">16</output></label>
 <label><span id="paintOpacityLabel">${t.brushOpacity}</span><input id="paintOpacity" type="range" min="0" max="100" value="100"><output id="paintOpacityOutput">100%</output></label>
 </div>
 <div id="paintSelectionActions" class="paint-selection-actions" hidden>
 <label>${t.rotateSelection}<input id="selectionDegrees" type="number" min="-360" max="360" value="0"></label>
 <button id="selectionApply" type="button">${t.applySelection}</button> <button id="selectionDelete" type="button">${t.deleteSelection}</button>
 <button id="selectionCopy" type="button">${t.copySelection}</button> <button id="selectionPaste" type="button">${t.pasteSelection}</button>
 <button id="selectionCancel" type="button">${t.cancelSelection}</button></div>
 <div class="paper"><canvas tabindex="0" aria-label="${t.surface}" aria-describedby="spacePanHint" width="1920" height="1080"></canvas></div>
 <aside id="paintLayerDock" aria-label="${t.layers}"></aside>
 </div>
 <nav id="viewControls" class="view-controls" aria-label="${t.viewControls}" aria-describedby="wheelZoomHint">
 <button id="fullscreen" type="button" aria-pressed="false">${t.fullscreen}</button>
 <button id="zoomOut" type="button" aria-label="${t.zoomOut}" title="${t.zoomOut}">−</button>
 <label><span id="zoomLabel">${t.zoom}</span><input id="zoom" type="range" min="100" max="400" step="25" value="100" aria-label="${t.zoom}"><output for="zoom">100%</output></label>
 <button id="zoomIn" type="button" aria-label="${t.zoomIn}" title="${t.zoomIn}">+</button>
 <button id="panUp" type="button" aria-label="${t.panUp}" title="${t.panUp}">↑</button>
 <button id="panLeft" type="button" aria-label="${t.panLeft}" title="${t.panLeft}">←</button>
 <button id="centerView" type="button">${t.centerView}</button>
 <button id="panRight" type="button" aria-label="${t.panRight}" title="${t.panRight}">→</button>
 <button id="panDown" type="button" aria-label="${t.panDown}" title="${t.panDown}">↓</button>
 <button id="viewHelp" type="button" popovertarget="viewTips">?</button>
 </nav>
 <div id="viewTips" popover>
 <p id="wheelZoomHint">${t.wheelZoomHint}</p>
 <p id="spacePanHint">${t.spacePanHint}</p>
 </div>
 <p id="fullscreenStatus" role="status" aria-live="polite"></p>
 <div id="simpleLayerGuard"><div id="editableLayerNotice" hidden>
 <p id="editableLayerStatus" role="status" aria-live="polite"></p>
 <button id="editableLayerAction" type="button"></button></div></div>
 <div id="advancedPanels" class="studio-bindings">
 <fieldset id="panelPreferences" class="layer-panel">
 <legend id="panelPreferencesLabel">${t.panelPreferences}</legend>
 <label><input id="showFilters" type="checkbox" checked> <span id="showFiltersLabel">${t.showFilters}</span></label>
 <label><input id="showTools" type="checkbox" checked> <span id="showToolsLabel">${t.showTools}</span></label>
 <label><input id="showColors" type="checkbox" checked> <span id="showColorsLabel">${t.showColors}</span></label>
 <label><input id="showHistory" type="checkbox" checked> <span id="showHistoryLabel">${t.showHistory}</span></label>
 <div class="panel-order-controls">
 <span id="moveFiltersLabel">${t.filterPanel}</span>
 <button id="moveFiltersUp" type="button" aria-label="${t.movePanelUp.replace("{name}", t.filterPanel)}">↑</button>
 <button id="moveFiltersDown" type="button" aria-label="${t.movePanelDown.replace("{name}", t.filterPanel)}">↓</button>
 ${([["Tools", t.tool], ["Colors", t.color], ["History", t.historyPanel]] as const).map(([id, name]) =>
   `<span id="move${id}Label">${name}</span><button id="move${id}Up" type="button" aria-label="${t.movePanelUp.replace("{name}", name)}">↑</button><button id="move${id}Down" type="button" aria-label="${t.movePanelDown.replace("{name}", name)}">↓</button>`).join("")}
 </div>
 <label><span id="panelSizeLabel">${t.panelSize}</span>
 <select id="panelSize"><option id="panelCompact" value="compact">${t.panelCompact}</option>
 <option id="panelNormal" value="normal">${t.panelNormal}</option>
 <option id="panelWide" value="wide">${t.panelWide}</option></select></label>
 <button id="resetPanels" type="button">${t.resetPanels}</button>
 </fieldset>
 <fieldset id="layerPanel" class="layer-panel">
 <legend id="layersLegend">${t.layers}</legend>
 <button id="addLayer" type="button" aria-describedby="layerLimitHint">${t.addLayer}</button>
 <button id="layerTransformOpen" type="button">${t.layerTransform}</button>
 <button id="layerMergeOpen" type="button">${t.layerMerge}</button>
 <p id="layerLimitHint" hidden>${t.layerLimit}</p>
 <p id="layerStatus" role="status" aria-live="polite"></p>
 <ul id="layerList" aria-labelledby="layersLegend"></ul>
 </fieldset>
 <fieldset id="filterPanel" class="layer-panel filter-panel">
 <legend id="filterLegend">${t.filterPanel}</legend>
 <label><span id="filterTargetLabel">${t.filterTarget}</span><select id="filterTarget" aria-describedby="filterTargetHint"><option id="filterTargetLayer" value="layer">${t.filterTargetLayer}</option><option id="filterTargetComposite" value="composite">${t.filterTargetComposite}</option></select></label>
 <p id="filterTargetHint">${t.filterCompositeLocked}</p>
 <label><span id="filterPresetLabel">${t.filterPreset}</span>
 <select id="filterPreset"><option id="filterInvertOption" value="invert">${t.filterInvert}</option><option id="filterGrayscaleOption" value="grayscale">${t.filterGrayscale}</option><option id="filterSepiaOption" value="sepia">${t.filterSepia}</option><option id="filterContrastOption" value="contrast">${t.filterContrast}</option><option id="filterVividOption" value="vivid">${t.filterVivid}</option><option id="filterPixelateOption" value="pixelate">${t.filterPixelate}</option><option id="filterBlurOption" value="blur">${t.filterBlur}</option><option id="filterNeonOption" value="neon">${t.filterNeon}</option></select></label>
 <label><span id="filterIntensityLabel">${t.filterIntensity}</span>
 <input id="filterIntensity" type="range" min="0" max="100" step="1" value="100" aria-describedby="filterHint filterStatus">
 <output id="filterIntensityOutput" for="filterIntensity">100%</output></label>
 <p id="filterHint">${t.filterHint}</p>
 <p id="filterStatus" role="status" aria-live="polite"></p>
 <div class="filter-actions">
 <button id="filterPreview" type="button">${t.filterPreview}</button>
 <button id="filterOriginal" type="button" disabled>${t.filterOriginal}</button>
 <button id="filterApply" type="button" disabled>${t.filterApply}</button>
 </div>
 <label><span id="filterHistoryLabel">${t.filterHistory}</span>
 <select id="filterHistory" aria-describedby="filterRemovalStatus"></select></label>
 <button id="filterRemove" type="button">${t.filterRemove}</button>
 <p id="filterRemovalStatus" role="status" aria-live="polite"></p>
 </fieldset>
 </div>
 <dialog id="layerTransformDialog" aria-labelledby="layerTransformTitle">
 <form id="layerTransformForm" novalidate><h2 id="layerTransformTitle">${t.layerTransform}</h2>
 <label><span id="transformDegreesLabel">${t.transformDegrees}</span><input id="transformDegrees" type="number" min="-360" max="360" step="any" required></label>
 <label><span id="transformScaleLabel">${t.transformScale}</span><input id="transformScale" type="number" min="0.01" max="10" step="any" required></label>
 <label><span id="transformCenterXLabel">${t.transformCenterX}</span><input id="transformCenterX" type="number" min="0" max="1" step="any" required></label>
 <label><span id="transformCenterYLabel">${t.transformCenterY}</span><input id="transformCenterY" type="number" min="0" max="1" step="any" required></label>
 <div id="transformOffsetControls"><label><span id="transformOffsetXLabel">${t.transformOffsetX}</span><input id="transformOffsetX" type="number" min="-1" max="1" step="any" required aria-describedby="transformOffsetHint"></label>
 <label><span id="transformOffsetYLabel">${t.transformOffsetY}</span><input id="transformOffsetY" type="number" min="-1" max="1" step="any" required aria-describedby="transformOffsetHint"></label>
 <p id="transformOffsetHint">${t.transformOffsetHint}</p></div>
 <p id="transformHint">${t.transformHint}</p>
 <div class="actions"><button id="layerTransformCancel" type="button">${t.cancel}</button><button id="layerTransformConfirm" type="submit">${t.transformConfirm}</button></div>
 </form></dialog>
 <dialog id="layerMergeDialog" aria-labelledby="layerMergeTitle" aria-describedby="layerMergeHint"><div class="dialog-fields">
 <h2 id="layerMergeTitle">${t.layerMerge}</h2><p id="layerMergeHint">${t.layerMergeHint}</p>
 <div class="actions"><button id="layerMergeCancel" type="button">${t.cancel}</button><button id="layerMergeConfirm" type="button">${t.layerMerge}</button></div>
 </div></dialog>
 <div class="tools">
 <div id="toolsGroup" class="tool-group">
<label><span id="toolLabel">${t.tool}</span>
<select id="tool" aria-describedby="toolHint">
${drawingTools.map((key) => `<option id="${key}" value="${key}">${t[key]}</option>`).join("")}
</select></label>
 <label id="pickerSourceControl" class="adjustment" hidden><span id="pickerSourceLabel">${t.pickerSource}</span>
 <select id="pickerSource"><option id="pickerComposite" value="composite">${t.pickerComposite}</option><option id="pickerActiveLayer" value="activeLayer">${t.pickerActiveLayer}</option></select></label>
 <label id="textControl" class="adjustment" hidden><span id="textLabel">${t.textLabel}</span><input id="caption" type="text" maxlength="256" autocomplete="off" aria-describedby="toolHint"></label>
 <label id="textSizeControl" class="adjustment" hidden><span id="textSizeLabel">${t.textSize}</span><input id="textSize" type="range" min="1" max="256" value="72"><output for="textSize">72</output></label>
 <div id="settingsGroup" class="tool-group">
 <label class="adjustment" id="widthControl"><span id="sizeLabel">${t.width}</span> <input id="size" type="range" min="1" max="100" value="16"><output for="size">16</output></label>
 <label class="adjustment" id="toleranceControl" hidden><span id="toleranceLabel">${t.tolerance}</span> <input id="tolerance" type="range" min="0" max="100" value="0"><output for="tolerance">0%</output></label>
 <label id="filledControl" hidden><input type="checkbox" id="filled"><span id="filledLabel">${t.filled}</span></label>
 </div>
 </div>
 <div id="colorsGroup" class="tool-group">
 <label><span id="colorLabel">${t.color}</span> <input type="color" id="color" value="#30204b"></label>
 <label><span id="paletteLabel">${t.paletteLabel}</span><select id="palette">
 <option id="paletteCustom" value="">${t.paletteCustom}</option>
 ${drawingPalette.map(({ key, value }) => `<option id="${key}" value="${value}">${t[key]}</option>`).join("")}
 </select></label>
 <button type="button" id="colorDetailsLabel" aria-haspopup="dialog">${t.colorDetails}</button>
 <dialog id="colorDialog" aria-labelledby="colorTitle"><div class="dialog-fields">
 <h2 id="colorTitle">${t.colorDetails}</h2>
 <label><span id="colorHexLabel">${t.colorHex}</span><input id="colorHex" type="text" value="#30204bff" maxlength="9" spellcheck="false" aria-describedby="colorHexHint"></label>
 <small id="colorHexHint">${t.colorHexHint}</small>
 <div class="rgb-controls">
 <label><span id="colorRedLabel">${t.colorRed}</span><input id="colorRed" type="number" min="0" max="255" step="1" inputmode="numeric"></label>
 <label><span id="colorGreenLabel">${t.colorGreen}</span><input id="colorGreen" type="number" min="0" max="255" step="1" inputmode="numeric"></label>
 <label><span id="colorBlueLabel">${t.colorBlue}</span><input id="colorBlue" type="number" min="0" max="255" step="1" inputmode="numeric"></label>
 </div>
 <label><span id="colorAlphaLabel">${t.colorAlpha}</span><input id="colorAlpha" type="range" min="0" max="100" value="100"><output for="colorAlpha">100%</output></label>
 <div class="actions"><button id="colorDone" type="button"></button></div></div></dialog>
 </div>
 <div id="historyGroup" class="tool-group">
 <button id="undo" disabled>${t.undo}</button>
 <button id="redo" disabled>${t.redo}</button>
 <button id="clear" disabled>${t.clear}</button>
 </div>
 <button id="exportPng" type="button">${t.exportPng}</button>
 <button id="openReadonly" type="button">${t.readonlyOpen}</button>
 </div>
 <dialog id="readonlyDialog" aria-labelledby="readonlyTitle">
 <h2 id="readonlyTitle">${t.readonlyTitle}</h2>
 <div id="readonlyContent"></div>
 <button id="closeReadonly" type="button" autofocus>${t.readonlyClose}</button>
 </dialog>
 <p id="exportPngStatus" role="status" aria-live="polite"></p>
 <dialog id="clearDialog" aria-labelledby="clearQuestion" aria-describedby="clearHint">
 <h2 id="clearQuestion">${t.clearQuestion}</h2>
 <p id="clearHint">${t.clearHint}</p>
 <div class="actions">
 <button id="cancel" autofocus>${t.cancel}</button>
 <button id="confirmClear">${t.confirmClear}</button>
 </div>
 </dialog>
 <dialog id="textDraftDialog" aria-labelledby="textDraftTitle">
 <form id="textDraftForm"><h2 id="textDraftTitle">${t.textDraftTitle}</h2>
 <label><span id="textDraftLabel">${t.textLabel}</span><input id="textDraftInput" type="text" maxlength="256" autocomplete="off" aria-describedby="textError"></label>
 <p id="textError" role="alert" hidden>${t.textError}</p>
 <div class="actions"><button id="textDraftCancel" type="button">${t.cancel}</button><button id="textDraftConfirm" type="submit">${t.textDraftConfirm}</button></div>
 </form></dialog>
 <p id="toolHint" aria-live="polite" hidden></p>
 <p id="notice" role="status">${t.notice}</p>
 <p id="journalBudgetNotice" role="status" aria-live="polite" hidden></p>
 </section></main>
 </body></html>`;
}

export function gameDrawingPage(locale: Locale, nonce: string, data: {
  drawingId: string; csrf: string; phaseRevision: number; sessionId: string; prompt: string;
  submitLabel: string; backLabel: string; leaveLabel: string; saved: string; saving: string; failed: string;
  clock: PhaseClock; serverTimeMs: number;
  accountId?: string;
  blindRelay?: { round: number; total: number; submittedCount: number; playerCount: number; instruction: string };
}) {
  const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const styles = ["preview.css", "neon-preview.css", "neon-studio.css"]
    .map((file) => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
  return drawingPage(locale, styles, nonce, false, true)
    .replace('<body data-studio="false" data-studio-layout="true">', `<body data-studio="false" data-studio-layout="true" data-game-editor="true"
      data-drawing-id="${escapeHtml(data.drawingId)}" data-csrf="${escapeHtml(data.csrf)}"
      data-phase-revision="${data.phaseRevision}" data-session-id="${escapeHtml(data.sessionId)}"
      data-sound-account="${escapeHtml(data.accountId ?? "")}" data-sound-key="${escapeHtml(data.sessionId)}:${data.phaseRevision}" data-sound-phase="draw"
      data-heartbeat="drawing" data-saved="${escapeHtml(data.saved)}" data-saving="${escapeHtml(data.saving)}" data-failed="${escapeHtml(data.failed)}">`)
    .replace('</head>', '<script type="module" src="/local-heartbeat.js"></script></head>')
    .replace('<header><a id="back"', `<header><a id="back"`)
    .replace(`href="/${locale === "en" ? "?lang=en" : ""}">${drawingMessages[locale].back}</a>`,
      `href="/play/${locale}">${escapeHtml(data.backLabel)}</a>`)
    .replace('<p id="unavailable"', `${data.blindRelay ? `<p class="relay-progress${data.blindRelay.round > 1 ? " relay-arrival" : ""}" role="status">${locale === "sv" ? "Ritomgång" : "Drawing round"} ${data.blindRelay.round} / ${data.blindRelay.total}
      · ${locale === "sv" ? "Inlämnade" : "Submitted"} <span data-relay-count>${data.blindRelay.submittedCount} / ${data.blindRelay.playerCount}</span></p>
      <p class="game-prompt">${escapeHtml(data.blindRelay.instruction)}</p>` : `<p class="game-prompt">${escapeHtml(data.prompt)}</p>`}
      <p id="game-clock" data-server-time="${data.serverTimeMs}"
        data-deadline="${data.clock.paused ? "" : data.clock.deadlineMs ?? ""}"
        data-remaining="${data.clock.paused ? data.clock.pausedRemainingMs : ""}"
        data-label="${locale === "sv" ? "Tid kvar" : "Time left"}" data-paused="${locale === "sv" ? "Pausad" : "Paused"}"></p>
      <p id="connection-status" role="status" aria-live="polite" data-lost="${escapeHtml(heartbeatMessages[locale].connectionLost)}"
        data-restored="${escapeHtml(heartbeatMessages[locale].connectionRestored)}"></p><p id="unavailable"`)
    .replace('</section></main>', `<div class="game-drawing-actions">
      <button id="submit" type="button" disabled>${escapeHtml(data.submitLabel)}</button>
      <form method="post" action="/play/${locale}">
        <input type="hidden" name="csrf" value="${escapeHtml(data.csrf)}">
        <button type="submit" name="action" value="leave">${escapeHtml(data.leaveLabel)}</button>
      </form>
    </div></section></main>`);
}
