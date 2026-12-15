# Lokal motivgranskning

Kör från projektroten med `node scripts/catalog-qa/audit.mjs` för strukturfynd och prioriterade granskningssignaler. Fynd ger en felkod till anroparen. Kör med `--review` för en JSON-rad per motiv med båda språken och granskningsskäl.

Alla motiv behöver mänsklig bedömning av betydelse, idiom och ålderslämplighet. Ordlistan ger enbart exempel på innehåll som kan behöva extra uppmärksamhet. Den kan missa olämpligt innehåll och flagga ofarliga ord. Verktyget godkänner inga motiv automatiskt.

Kör `node --test scripts/catalog-qa/audit.test.mjs` för syntetiska prov.

## Möjliga närdubbletter

Kör `node scripts/catalog-qa/audit.mjs --similar` för högst 30 granskningsförslag. Verktyget jämför svenska och engelska var för sig. Orden normaliseras till NFC och gemener, delas vid tecken utanför bokstäver och siffror och en kort lista vanliga småord tas bort. Likheten är antalet gemensamma unika ord delat med antalet unika ord i båda texterna tillsammans. Minst tre gemensamma ord och likhet 0,65 krävs. Resultaten sorteras efter fallande likhet, språk och katalogindex.

Förslagen visar ordöverlappning och behöver mänsklig bedömning. Böjningar och synonymer kan missas, och motiv med samma ord kan ha olika betydelse. Likhet ändrar inga motiv och ger ingen felkod. Strukturfynd ger fortsatt felkod.

Kör `node --test scripts/catalog-qa/*.test.mjs` för samtliga syntetiska prov.
