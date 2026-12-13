# multiplayer: modulregler

Ägare: **multiplayer**. Respektera root AGENTS.md.

## Ansvar
Privata rum, rumskoder, länkar, host, lobby Ready/Start, presence/reconnect, rollbyte och permissions. Ingen klientauktoritet.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DATABASE.md.

## Gräns
Arbeta endast i modules/multiplayer/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
