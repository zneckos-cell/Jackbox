# authentication: modulregler

Ägare: **auth-profiles**. Respektera root AGENTS.md.

## Ansvar
Auth-adapter, frivilliga konton/gäster, sessionpersistens, verifiering/lösenordsåterställning och säker guest-link.

## Obligatorisk läsning
docs/REQUIREMENTS.md, docs/ARCHITECTURE.md, docs/CONTRACTS.md, docs/ROADMAP.md, docs/TESTING.md, docs/DATABASE.md.

## Gräns
Arbeta endast i modules/authentication/ och andra uttryckligen tilldelade sökvägar. Exponera publika typer/API enligt godkänt kontrakt. Ändra inte andra modulers interna filer, delad låsfil eller rotspec utan samordning. Skriv lokala tester för lyckade/fel-fall. Inga påhittade testresultat. Rapportera verklig status till arkitekturagenten.
