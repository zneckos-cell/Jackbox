# ADR 0014 · Lokal kontrastprototyp

**Status: FÖRSLAG för lokal utveckling. Serversynk är öppen.**

## Val

Kontrast på ett synligt och olåst rasterlager kräver engineVersion 0.4.0. För varje RGB-kanal beräknas `round(clamp(127.5 + (C - 127.5) * (1 + intensity), 0, 255))`. Intensiteten 0 är identitet och 1 dubblar avståndet från mittpunkten. Alfa bevaras. Förhandsvisning är tillfällig och tillämpning skapar en ångringsbar operation.

Äldre dokument behåller tidigare filterstöd. Formatversion och operationsfält ändras inte. Serversynk kräver separat versionsförhandling.

## Alternativ och följder

En annan kontrastkurva skulle ge andra pixlar. Den linjära regeln är enkel att reproducera. En optimerad kanaluppslagning kan utvärderas efter pixelprov och mätning. Prestanda på målutrustning är fortsatt öppen.

## Verifiering

Prova exakta byte, klippning, intensitet, alfa, filterordning, preview, avbryt, commit, undo/redo och återspelning. Kontrollera versionsspärr och lokaliserad editor i Edge.
