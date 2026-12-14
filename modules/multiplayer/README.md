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

Kommandot `lockRoom` finns i kontrakt 0.1.0 medan `RoomSnapshot` saknar låsstatus. `applyMockLobbyCommand` håller den separat för lokala prov. `checkMockJoin` provar enbart rumskod och lås för nyanslutning. Den beviljar aldrig medlemskap. Serverlagring, spärr av aktiva kanaler vid avlägsnande och återanslutning med verifierad identitet återstår. Samordnaren behöver besluta hur låsstatus visas i en framtida rumsvy.
