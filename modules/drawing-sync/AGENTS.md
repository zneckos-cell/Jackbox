# drawing-sync: modulregler

Ägare: **drawing-sync**. Respektera root AGENTS.md.

## Ansvar
Realtime preview och committed ops, snapshots, journal/outbox, reconnect, revisions, readonly spectators. Ingen ändring av scoring/logik eller room permissions på eget initiativ.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DRAWING_ENGINE.md, docs/GAME_RULES.md, docs/DATABASE.md.

## Gräns
Arbeta endast i modules/drawing-sync/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
