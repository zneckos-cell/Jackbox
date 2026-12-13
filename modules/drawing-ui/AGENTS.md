# drawing-ui: modulregler

Ägare: **drawing-ui**. Respektera root AGENTS.md.

## Ansvar
Samma engine i enkelt/avancerat läge, alla verktyg, färger, zoom, shortcuts, touch, layout/paneler och readonly canvas. Ingen serverlogik.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DRAWING_ENGINE.md, docs/GAME_RULES.md, docs/DESIGN_SYSTEM.md.

## Gräns
Arbeta endast i modules/drawing-ui/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
