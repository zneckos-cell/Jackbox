# drawing-engine: modulregler

Ägare: **drawing-engine**. Respektera root AGENTS.md.

## Ansvar
Fristående dokumentmodell, raster/renderer, verktyg, lager/filter, historik, snapshot/operationer, export. Ingen React, spel, auth eller direkt nätverk.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DRAWING_ENGINE.md, docs/GAME_RULES.md.

## Gräns
Arbeta endast i modules/drawing-engine/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
