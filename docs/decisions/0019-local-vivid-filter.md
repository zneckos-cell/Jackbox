# ADR 0019 · Lokalt filter för starka färger

**Status: FÖRSLAG för lokal utveckling.**

## Val

Vivid ökar färgmättnaden på ett olåst rasterlager. Beräkna luminans från RGB-byte med vikterna 0,299, 0,587 och 0,114. Skala varje kanals avvikelse från luminansen med 1 plus intensiteten. Begränsa resultatet till byteintervallet och avrunda. Alfa bevaras. Engine 0.7 krävs.

## Alternativ och följder

Färgrymdsbaserad mättnad skulle ge andra resultat. Den valda beräkningen är deterministisk för lokala prov och kan ge klippning i starka färger. Förhandsvisning och tillämpning använder samma beräkning. Serversynk och kompatibilitetsförhandling återstår.
