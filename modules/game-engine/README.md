# Spelmotor

Paketet innehåller lokala, rena fasövergångar för en betrodd serveranropare. `createPhase`, `pausePhase`, `resumePhase`, `advancePhase` och `advanceDuePhase` använder befintliga Clock, PhaseClock och PhaseKey. En fasrevision ändras vid övergång, paus och återupptagning. Gamla jobb avvisas genom revisionskontroll. Vid deadline är nya manuella övergångar för sena. Försenade tidsjobb räknar nästa deadline från föregående deadline för att möjliggöra återhämtning efter driftstopp.

Anroparen måste verifiera identitet, medlemskap, värdbehörighet, spelregler och tillåten övergång. Servern måste läsa auktoritativ tid efter låsning och spara tillstånd, kvitto och jobb atomärt. Funktionerna tillhandahåller ingen databas, kö, autentisering eller nätverk. Spelspecifika regler och deadlines väljs av spelmodulen.

Efter rotbygget kör `pnpm --filter @jackbox/game-engine run check:module`. Proven använder FakeClock för gränstid, dubbla jobb, paus, återupptagning och försenad bearbetning.
