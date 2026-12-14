# ADR 0008 · Tröskel för tvåfärgskarta vid lager-preview

2026-12-15 · Intern prestandajustering, kandidat verifierad lokalt

## Kontext

Den privata tvåfärgskartan var begränsad till korrigeringsintervall på minst 65 536 pixlar. Den realistiska pennkurvan i `D05_PROFILE=input` gav 4 635 radanrop, men det var anropsantalet; det korrekta sammanlagda pixelspannet i intervallen är 38 227 pixlar per preview. Den gamla gränsen lämnade därför pennkurvan på radvägen.

## Val

FÖRSLAG: sänk `MIN_COLOR_MAP_PIXELS` till 32 768 pixlar i korrigeringsintervallen för den befintliga säkra specialvägen: exakt ett betrott raster, högst två kompletta RGBA-värden i intervallen och en giltig opak prefixcache. Färgskanningen kontrollerar alla intervallpixlar innan kartan används. En tredje färg eller ett ogiltigt raster behåller exakt radvis reservrendering. Brush-guard fortsätter att hoppa över den valfria färgskanningen.

Alternativet är att behålla 65 536 och låta pennkurvan använda radvägen. Den vägen gör mindre kontrollarbete för intervall mellan 32 768 och 65 535 pixlar, men mätningarna på Edge 159 visar högre p95 för den representativa pennkurvan vid 5, 10 och 20 lager. Gränsproven vid 32 767/32 768, ett sent tredje färgvärde och bytejämförelse passerar.

## Evidens och begränsning

Två separata Edge 159-processer, tolv mätningar per väg och profil, gav för pennans preview-render-p95:

| Lager | Radreserv | Kartkandidat |
| --- | ---: | ---: |
| 5 | 10,9–13,0 ms | 10,4–10,5 ms |
| 10 | 11,0–13,0 ms | 7,5–9,9 ms |
| 20 | 12,6–14,6 ms | 8,2–9,7 ms |

Samtliga parade kontrollpixlar var identiska. `check:module` passerade 95 tester och båda Edge-körningarna passerade browser-smoket. Detta är syntetisk desktopdata på en maskin. Mobil, små intervall och sena tredje färger på svag hårdvara behöver fortfarande mätas; resultatet visar inte stabila 60 FPS. Behåll gränsen som en intern, reversibel kandidat och ompröva den om bredare profiler eller mobilprov visar kostnad.
