# utils: modulregler

Ägare: **architecture**. Respektera root AGENTS.md.

## Ansvar
Små rena hjälpfunktioner, inga spelberoenden.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md.

## Gräns
Arbeta endast i shared/utils/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
