# Multiplayer

Första steget i fas 1 provar R02–R04 lokalt med `roomFixture()`. Regeln i `src/lobby.ts` arbetar på en kopia av en betrodd rumsvy. En framtida serveradapter måste verifiera identitet och aktuellt medlemskap innan den anger aktörens PlayerId. Klienten får bara ange ett kommando.

Minst två aktiva måste först vara redo och sedan var för sig bekräfta start. Åskådare räknas aldrig in. Ändrad aktiv uppställning, ändrade regler eller återkallad beredskap nollställer alla startbekräftelser. En oförändrad inställning behåller revisionen. Vid inaktivering av åskådare i ett rum med publik returnerar provet konflikt tills värden hanterat deltagarna.

Kör från projektroten efter installation.

```powershell
pnpm build
pnpm --filter @jackbox/multiplayer run check:module
```

Testerna provar båda ordningsföljderna för en regeländring och sista bekräftelsen. `hasStartConsensus` markerar när servern ska låsa uppställning och regler i samma transaktion. Verklig samtidighet, kvitton för återförsök, anslutning, återanslutning, värdbyte och flerklientstest återstår. Inga sessionsdata sparas här.
