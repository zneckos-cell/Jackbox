# web: modulregler

Ägare: **web**. Respektera root AGENTS.md.

## Ansvar
Huvudapp och app-shell, routing, gemensam UI-komposition och i18n. Importera spelmoduler genom publika API, ingen duplicerad ritmotor.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DESIGN_SYSTEM.md.

## Gräns
Arbeta endast i apps/web/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
