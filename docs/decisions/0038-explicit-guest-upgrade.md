# ADR 0038 · Uttrycklig gästuppgradering

**BESLUTAT**, 2026-12-15. Robert godkände att gäster uttryckligen kan överföra sin spelhistorik och sina teckningar till ett konto.

## Lokal lösning

Användaren loggar in i samma webbläsarprofil som gästen och bekräftar överföringen efter en förhandsvisning. Servern verifierar båda identiteterna. Ett konto som redan förekommer i samma rum får en konflikt för överföringen. Pågående spel behöver avslutas innan överföring. Lobbymedlemskap och avslutad historik kan överföras. Överföringen ska bevara spelar- och ritningsidentifierare och tåla återförsök.

Avslutade spel blir tillgängliga från kontots historik. Gästreferensen spärras efter lyckad överföring. Om historiskt ägarskap inte kan styrkas av serverns uppgifter avvisas överföringen.

## Konsekvenser

Överföringen kräver beständig koppling och samordning med samtidiga spelanrop. Vid konflikt eller misslyckad transaktion ska gästdata förbli oförändrade. Lokal session eller gästreferens som har gått ut kan inte användas för överföring. Extern drift behöver en separat säkerhetsgranskning.

## Underlag

* [ADR 0037](0037-guest-account-linking.md) beskriver tidigare alternativ.
* [PostgreSQLs radlås](https://www.postgresql.org/docs/17/explicit-locking.html) beskriver transaktionslåsning.
* [OWASP:s sessionsvägledning](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet) beskriver skydd av sessionsbundna åtgärder.
