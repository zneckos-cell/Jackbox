# drawing-ui

`@jackbox/drawing-ui/history` exporterar `bindEditorHistory` för ångra- och gör om-knappar. Anroparen skickar handlingar och uppdaterar tillgänglighet med `setAvailability()` när historiken ändras. `destroy()` tar bort lyssnarna. Bindningen lagrar ingen rithistorik och använder ingen motor.

`@jackbox/drawing-ui/mode` exporterar `bindEditorMode`, ett ramverksfritt UI-controller för enkelt/avancerat läge. Den visar eller döljer avancerade paneler, uppdaterar knapp/status med anroparens svenska och engelska labels och tar bort sin click-lyssnare genom `destroy()`. Den tar inte emot canvas eller engine och kan därför inte ändra ritning eller historik.

`@jackbox/drawing-ui/shortcuts` exporterar `bindEditorShortcuts` för den lokala genvägsprototypen enligt [ADR 0010](../../docs/decisions/0010-editor-shortcuts.md). Den översätter verktygsbokstäver och Ctrl/Cmd+Z/Y till callbacks, ignorerar redigerbara fält och har `destroy()` för att ta bort tangentlyssnaren. Den tar inte emot engine, canvas eller användartext.

Webbens lokala rityta använder alla tre bindningarna. Edge-proven kontrollerar att verktygsväxling fungerar, att textinmatning inte fångas och att samma canvas, pixlar, revision och undo/redo består vid lägesbyte. Historikknappar och tangentbord går genom samma handlingar. En full editor med färger, zoom, touch, full layout/paneler och readonly canvas är fortsatt planerad.

Kör `pnpm --filter @jackbox/drawing-ui run check:module` för lint, typkontroll, bygge och controllerprov.

Ägare: drawing-ui. Läs AGENTS.md och dokumentationen i projektroten.
