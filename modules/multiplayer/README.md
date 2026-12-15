# Multiplayer

Första steget i fas 1 provar R02–R04 lokalt med `roomFixture()`. Regeln i `src/lobby.ts` arbetar på en kopia av en betrodd rumsvy. En framtida serveradapter måste verifiera identitet och aktuellt medlemskap innan den anger aktörens PlayerId. Klienten får bara ange ett kommando.

Minst två aktiva måste först vara redo och sedan var för sig bekräfta start. Åskådare räknas aldrig in. Ändrad aktiv uppställning, ändrade regler eller återkallad beredskap nollställer alla startbekräftelser. En oförändrad inställning behåller revisionen. Vid inaktivering av åskådare i ett rum med publik returnerar provet konflikt tills värden hanterat deltagarna.

Kör från projektroten efter installation.

```powershell
pnpm build
pnpm --filter @jackbox/multiplayer run check:module
```

Testerna provar båda ordningsföljderna för en regeländring och sista bekräftelsen. `hasStartConsensus` markerar när servern ska låsa uppställning och regler i samma transaktion. Verklig samtidighet, kvitton för återförsök, anslutning, återanslutning, automatisk värdväxling och flerklientstest återstår. Inga sessionsdata sparas här.

## Lokala förberedelser för fas 2

R05 omfattar nu manuellt värdbyte och avlägsnande av deltagare i lobbyn. I provet kan värden överlåta rollen till en ansluten spelare eller åskådare. En värd måste överlåta rollen innan en annan värd kan avlägsna den tidigare värden. En borttagen aktiv deltagare nollställer alla startbekräftelser. Ett rent värdbyte eller en borttagen åskådare bevarar dem.

Kommandot `lockRoom` finns i kontrakt 0.1.0 medan `RoomSnapshot` saknar låsstatus. `applyMockLobbyCommand` håller den separat för lokala prov. `checkMockJoin` provar enbart rumskod och lås för nyanslutning. Den beviljar aldrig medlemskap.

`src/testing/reconnect.ts` tillhandahåller `createMockMembershipFixture()` för lokala R05/R06-prov. Den utfärdar ett syntetiskt medlemskapstoken skilt från rumskoden, behåller samma `PlayerId` när testet kopplar från och återansluter, och spärrar token när värden lyckas avlägsna deltagaren. Nya deltagare blir åskådare om en session redan pågår; övriga går in som aktiva tills gränsen nås. Funktionen är en minnesbaserad testdubbel, inte autentisering eller nätverksserver. Det separata browserprovet nedan visar två klientkontexter mot mocken. Serverlagring, spärr av aktiva kanaler vid avlägsnande, automatisk värdväxling och återanslutningsfrist återstår. Samordnaren behöver besluta hur låsstatus visas i en framtida rumsvy.

En ny aktiv deltagare i testlobbyn nollställer Start för alla men behåller tidigare Ready. En ny åskådare påverkar inga bekräftelser. När sista aktiva har bekräftat nekar provet nya anslutningar med "conflict" tills servern har skapat sessionen. Samma fel gäller vid kontraktets gräns på 64 deltagare. Rumslåset tillåter redan registrerade medlemmar att återansluta.

## Två separata webbläsarklienter

Kör `pnpm --filter @jackbox/multiplayer run test:browser` på Windows med installerad Edge. Provet startar en loopback-HTTP-server och två Playwright-kontexter. De delar enbart minnesbaserad testfixture: en klient går med i rummet, båda ändrar Ready och bekräftar Start, och den ena kopplar från och återansluter efter omladdning med samma `PlayerId`. Provet når lobbykonsensus men skapar ingen spelsession.

Detta verifierar isolerad webbläsarlagring och gemensamt lobbytillstånd i en lokal mock. Det verifierar inte riktig backend, nätverksåterhämtning, autentisering, atomära databasskrivningar eller fysisk mobil. Fixture, HTTP-server och klientgränssnittet i provet är testkod; de är inte produktions-API:er.

## Anslutning i lokalt lobbyprov

En frånkopplad aktiv deltagare blockerar startkonsensus tills deltagaren återansluter eller värden ändrar uppställningen. Frånkopplade aktörer får inte utföra lobbykommandon. Åskådare blockerar aldrig start. Detta är en ren minnesmodell. Servern måste verifiera identitet, närvaro och revision atomärt före start.
