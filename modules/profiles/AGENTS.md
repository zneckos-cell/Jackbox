# profiles: modulregler

Ägare: **auth-profiles**. Respektera root AGENTS.md.

## Ansvar
Privata profiler, preferenser, kontoändringar, dataexport/radering, grund för historik och statistik. Exponera aldrig email.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DATABASE.md.

## Gräns
Arbeta endast i modules/profiles/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
