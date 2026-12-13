# game-engine: modulregler

Ägare: **game-engine**. Respektera root AGENTS.md.

## Ansvar
Ren gemensam state machine, command validation, clock, settings, round/phase, idempotent deadlines. Spelspecifika plugins får äga sina egna regler.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DATABASE.md.

## Gräns
Arbeta endast i modules/game-engine/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
