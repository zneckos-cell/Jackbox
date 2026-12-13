# server: modulregler

Ägare: **game-engine**. Respektera root AGENTS.md.

## Ansvar
Reserverat serverlager: auktoritativa kommandon, deadlines, transactions/worker och permissions. Välj efter godkänd ADR, inte separat server i onödan.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DESIGN_SYSTEM.md, docs/DATABASE.md.

## Gräns
Arbeta endast i apps/server/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
