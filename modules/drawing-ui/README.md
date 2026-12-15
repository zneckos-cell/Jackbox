# drawing-ui

`@jackbox/drawing-ui/mode` exporterar `bindEditorMode`, ett ramverksfritt UI-controller för enkelt/avancerat läge. Den visar eller döljer avancerade paneler, uppdaterar knapp/status med anroparens svenska och engelska labels och tar bort sin click-lyssnare genom `destroy()`. Den tar inte emot canvas eller engine och kan därför inte ändra ritning eller historik.

Webbens lokala rityta använder controllern. Dess Edge-prov bevisar att samma canvas, pixlar, revision och undo/redo består vid lägesbyte. En full editor med alla verktyg, färger, zoom, shortcuts, touch, layout/paneler och readonly canvas är fortsatt planerad; modulen innehåller ännu bara detta modeflöde.

Kör `pnpm --filter @jackbox/drawing-ui run check:module` för lint, typkontroll, bygge och controllerprov.

Ägare: drawing-ui. Läs AGENTS.md och dokumentationen i projektroten.
