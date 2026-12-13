# config: modulregler

Ägare: **architecture**. Respektera root AGENTS.md.

## Ansvar
Gemensam miljökonfiguration, client/server-gräns, inga hemligheter.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md.

## Gräns
Arbeta endast i shared/config/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
