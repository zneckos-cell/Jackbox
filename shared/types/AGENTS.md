# types: modulregler

Ägare: **architecture**. Respektera root AGENTS.md.

## Ansvar
Publika delade contracts, ID, versionerade schemas och data fixtures; endast godkända API-förändringar.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md.

## Gräns
Arbeta endast i shared/types/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
