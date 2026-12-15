# ADR 0012 · Högst tio ritlager

**Status: BESLUTAT av Robert 2026-12-15.**

## Beslut

Alla ritdokument får innehålla högst 10 lager. `MAX_DRAWING_LAYERS` i kontrakt 0.3.0 styr validering, motor och editor. Ordningens index är 0–9. Lagerantalet omfattar även dolda och låsta lager.

## Konsekvenser

Dokument med 11–20 lager avvisas av det nya kontraktet. Ingen automatisk trunkering eller omskrivning görs. Eventuell migrering av äldre lokala dokument behöver ett separat uttryckligt val som bevarar originalet. Formatversion och operationsfält är oförändrade. Tidigare prestandamätningar med 20 lager är historiska och ingår inte i nya mål. Prestanda upp till 10 lager behöver fortsatt verifieras på målutrustning.

## Verifiering

Prova att 10 lager accepteras och 11 avvisas i schema och motor. Kontrollera att skapa och duplicera spärras vid gränsen och att omordning utanför intervallet avvisas.
