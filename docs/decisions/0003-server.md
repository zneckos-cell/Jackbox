# ADR 0003 · Sluttid, återförsök och behörigheter

2026-12-13 · Godkänt av Robert för fas 0 Kraven på serverstyrda faser, tid, poäng, behörigheter och dubbel startbekräftelse är BESLUTADE.

## Val och konsekvens

Föreslår en beständig serverprocess i `apps/server` med API, arbetskö och privata anslutningar. Postgres lagrar session, slutrevision, kvitton och förfallojobb. En hanterad schemaläggare med databasfunktion är ett alternativ om fördröjning och återstart uppfyller samma tester. Webbläsartimers och meddelandetransport kan inte själva garantera övergångar när alla lämnat. En process som alltid är igång innebär driftansvar och kan kosta pengar.

1. Begränsa storleken före avkodning, validera schema, verifiera aktör och medlemskap. Lås rummet eller sessionen och vid behov dokumentet i samma fasta ordning. Kontrollera åter behörigheten efter låsning. Inget klientfält bestämmer aktör, resultat, tid eller roll.
2. Slå upp kvitto med unik nyckel för verifierad identitet, kommando-ID och avgränsning till rum/session. För skapande och anslutning används identitet och kommando-ID redan före medlemskap. Spara hash av normaliserat kommando. Samma begäran ger samma kvitto, förändrad last ger konflikt. Återlämna aldrig privata data från gamla behörigheter.
3. För nytt arbete läs databasens `clock_timestamp()` efter låsning. Godkänn till och med sista tidpunkten **före** deadline, ingen respit. En köad ändring kan därför bli sen. Mät köfördröjning. Vid förfallen tid frys senast giltiga revision och behandla sluttiden innan nya kommandon. Kontrollera fas, revision, lås, uppdrag och tillåtna parametrar i transaktionen.
4. Skriv händelse, ny status, kvitto och eventuellt nytt jobb atomärt. Håll `phaseRevision` separat från löpande händelserevision. Ny fas, paus och återupptagning ökar fasrevisionen. Paus sparar återstående millisekunder eller null för otidsatt fas. Vid fortsatt spel skapas ny deadline utifrån servertid. Ett gammalt jobb eller en dubblett ändrar inget.
5. Jobbnyckel per session, fasrevision och typ. Hämta förfallna jobb vid start och löpande, med korta återtagbara reservationer, kontrollera revision och deadline igen under sessionslås. Använd `SKIP LOCKED` enbart i jobbkön. Återstart reparerar saknade jobb från sessionens deadline. Lås final per uppdrag med unik nyckel. Export från fryst revision får återförsökas separat.
6. Vid start krävs minst två aktiva, Ready från alla och separat Start från alla. Ändringar i aktiv lista eller regler nollställer Start och ökar lobbyrevisionen. Servern fryser uppställning och regler i en transaktion. Åskådare ingår aldrig i villkoret.

## Projektioner och återkallelse

| Vem | Läsning under ritning | Skrivning |
| --- | --- | --- |
| Aktiv, även värd | Egen tilldelade bild. I gemensam stafett syns gemensam bild. | Enbart aktuell ritare på tillåtna lager |
| Åskådare | Vald bild med aktivt medlemskap och tillåten livevisning | Aldrig ritoperationer |
| Avlägsnad, okänd eller fel rum/fas | Ingen | Ingen |

Utgå från nekad åtkomst. Före varje snapshot, prenumeration och utskick verifierar servern den aktuella tilldelningen. Vid kick eller rollbyte dras behörigheten in, kanalen stängs och gamla köade meddelanden kastas. Privata bilddata ska gå via kontrollerad serverkanal. [Supabase Realtime](https://supabase.com/docs/guides/realtime/authorization) kan cachelagra behörigheter för en befintlig anslutning. Enbart en uppdaterad RLS-rad ger därför inte önskad omedelbar återkallelse.

Rösta mot ett nytt tillfälligt visnings-ID per bild. Kopplingen till live-ID och originalfil stannar på servern tills avslöjande. Dölj upphovsperson, länkar och filmetadata. Bara väljaren får motivförslag. Endast säkra projektioner och felkoder får nå klienterna. Se [datamatrisen](../DATABASE.md).

## Verifiering

Kör R02–R06, G03–G06, S01–S05, SEC01–02 i riktig lokal testmiljö. Två samtidiga starter, leverans på tidsgräns, två jobb, paus tätt före sluttid, krasch mellan transaktion och besked, omstart med noll klienter samt återkallelse under öppen kanal ska ge exakt ett giltigt resultat utan läckor. Testdubbeln täcker delar av detta, ingen worker eller databas har byggts.

Underlag från PostgreSQL om [kötilldelning och lås](https://www.postgresql.org/docs/current/sql-select.html) och [tidsfunktioner](https://www.postgresql.org/docs/current/functions-datetime.html).
