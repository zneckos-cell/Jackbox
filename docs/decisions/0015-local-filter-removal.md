# ADR 0015 · Ta bort enskilt ritfilter

**Status: FÖRSLAG för lokal utveckling. Serversynk är öppen.**

## Val

`filterRemove` använder befintligt index i dokumentets ordnade filterlista. Engine 0.5.0 tillåter borttagning på ett olåst rasterlager. Äldre dokument behåller sitt filterstöd och avvisar borttagningsoperationen. Kompositmål förblir öppet. Borttagning är journalförd och kan ångras och göras om.

## Alternativ och följder

Ett nytt filter-ID skulle kräva ändrat kontrakt. Index följer befintligt operationsfält och dokumentrevisionen skyddar mot inaktuella kommandon. Efter borttagning flyttas senare index. Värden måste därför läsa om listan efter varje ändring. En pågående förhandsvisning avbryts vid dokumentändring.

## Verifiering

Prova flera lager och filter, låsta mål, ogiltiga index, äldre versioner, historik och journalåterställning. Kontrollera fokus och språk i webbläsaren.
