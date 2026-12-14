# Ritmotor · första pennsteget

Välj `pen`, `brush` eller `eraser` med `setTool`. Penseln har mjuka kanter. Suddgummit tar bort pixlar från ritlagret och visar dokumentets bakgrund. Bredden styrs av valt verktygsvärde. Separat lagerkomposition kan ändra avrundningen för halvtransparenta penndrag på färgad bakgrund jämfört med det första pennprovet.

`@jackbox/drawing-engine/journal` exponerar journalen som ett separat API. Se [lagring och återställning](src/storage/README.md).

Linje, rektangel och ellips förhandsvisas under draget och sparas som en operation vid släpp. Shift snäpper linjer till 45 graders steg och begränsar rektangel och ellips till kvadrat respektive cirkel. Konturerna på rektangel och ellips växer inåt. Fyllning utgår från den valda punkten och ersätter sammanhängande pixlar på ritlagret. Toleransen gäller största skillnaden i någon RGBA-kanal mot startpunkten. Fyllningen körs synkront och stora ytor kan ge märkbar väntetid.

Anropa `createPenDocument(initial)` från `@jackbox/drawing-engine` med ett giltigt `DrawingDocument` på revision noll, ett synligt normalt lager med full opacitet och utan filter. Ange lager-ID och namn i dokumentet så att återspelaren får samma utgångspunkt. Ett ogiltigt startdokument kastar fel före allokering.

Gränssnittet är en delmängd av `DrawingEngine`. Välj penna med `setTool`, skicka normaliserade pekpunkter med `input` och visa med `render` på en lika stor Canvas 2D-yta. Pixelbufferten uppdateras även under pågående drag. En pekare åt gången. Avbrott återställer senaste färdiga bild. Tryck sparas men pennans bredd är fast.

`onCommittedOperation` lämnar en journal till anroparen. Vid uppsläpp delas drag över 512 punkter i delar med gemensamt strokeId. Ångra och gör om pekar på första delens opId. Nytt drag efter ångra bryter grenen. `replay` tar emot ordnade kvitterade operationer utan återsändning. Alla delar krävs för att avsluta draget.

Kör `pnpm build` i roten och sedan `pnpm --filter @jackbox/drawing-engine run check:module`. D01/D03/D04/S02 täcks delvis av byteprov med simulerat Canvas-mål, inklusive 100 ångra/gör om. Inga nya beroenden.

Kärnan beräknar skarpa pennpixlar i dokumentstorlek på CPU och skriver via Canvas 2D. Den behåller punkthistorik i minnet och spelar om vid ångra/gör om. Begränsningar är lång historik, helbildskopia vid render och osparat pågående drag. Nästa steg är verkligt pekprov med mätning, ändrade rutor, lokal journal, kontrollpunkter, hantering av avbruten överföring och fler verktyg enligt [ritplanen](../../docs/DRAWING_ENGINE.md).

## Canvas och pekinmatning

Anropa `bindPenCanvas(canvas, engine)` när ritytan har explicita CSS-mått utan kant eller utfyllnad. Kopplingen skalar visningen efter CSS-mått och pixeltäthet och håller dokumentet i dess ursprungliga upplösning. Anropa `refresh()` efter ändringar utifrån, exempelvis ångra. Anropa `dispose()` när ytan stängs.

Efter `pnpm build` i roten körs `pnpm --filter @jackbox/drawing-engine test:browser`. Provet använder riktig Canvas i Edge på Windows eller Chrome på övriga system. Det täcker mus utanför ytan, avbrott och förlorad pekarinfångning, omskalning, emulerad touch och DPR. Vid DPR-byte i testet begärs omritning uttryckligen eftersom webbläsarens emulering kan utebli från att skicka en ändringshändelse.

Windows, Edge 159.0.4402.55, 1920×1080 och DPR 2. Ett aktivt ritlager kompletterades med 0, 4 eller 19 statiska Canvas-ytor. 90 musrörelser, 60 emulerade touchrörelser och 40 storleksändringar per körning. Synkront ritarbete inklusive slutlig kopiering till visningsytan låg på p50 2,0–2,5 ms och p95 2,4–3,4 ms. Pekinmatning låg på p95 0,1 ms. Intervallet mellan bildrutorna låg på p95 16,7–16,8 ms. Detta är ett kort skrivbordsprov. Fysiska mobiler och flera redigerbara lager behöver egna mätningar.

### Pipett och rensa

`engine.sampleColor({ x, y })` läser den synliga kompositen inklusive eventuell förhandsvisning och returnerar `#rrggbbaa` utan att skapa historik. Koordinaterna 0 och 1 motsvarar första respektive sista pixeln längs varje axel. Motorn avrundar till närmaste pixel och kastar `RangeError` för värden utanför intervallet eller icke-ändliga tal.

Gränssnittet ska be om bekräftelse före `engine.clear()`. Anropet rensar dokumentets enda lager till bakgrunden i ett ångrabart steg. Låst lager och pågående drag stoppar rensningen. Journal och återspelning stöder både lagrets id och `composite` som mål i denna enlagersversion.

### Första lagersteget

Motorn stöder nu dokument med ett eller flera rasterlager i normal blandning med opacitet 1. Nya lager får transparenta pixlar och allokeras först när de ritas på eller rensas. `layerCreate` lägger lagret överst, och `layerVisibility` visar eller döljer ett lager. Båda är committade ritoperationer och kan ångras, göras om, återspelas och sparas i samma journalformat v1. Kompositionen följer `orderedLayers` nerifrån och upp; dokumentbakgrunden visas när inga pixlar täcker den.

`createPenDocument` returnerar även det lokala UI-tillståndet `getActiveLayer(): LayerId` och `selectLayer(layerId): DrawingResult`. Valet skapar ingen ritoperation. Motorn tillåter att ett dolt lager väljs och ändras; ett avancerat gränssnitt måste därför tydligt visa när det aktiva lagret är dolt. Ett nytt lager blir aktivt. Om ångra tar bort det aktiva lagret väljs ett synligt olåst lager i första hand, och ritverktyget följer det nya valet.

I detta steg är ta bort, duplicera, byta namn, ändra ordning, lås, opacitet/blandläge, sammanfogning, transformering och filter ännu inte implementerade. Flerlagersdokument begränsas därför tills vidare till normal blandning och opacitet 1. `clear` riktad mot ett lager fungerar; `composite`-rensning avvisas när dokumentet har flera lager. Lager-/pixelfunktionen är endast verifierad lokalt, inte med livesynk, fysisk touch eller 20-lagers arbetsbelastning på mobil.

#### Mätning av lagerkomposition

`Raster.render()` återanvänder nu en `ImageData` per målrityta med en `WeakMap`. Det undviker att skapa en ny ~8,3 MB pixelbuffert vid varje 1920×1080-rendering. Enhetstestet kontrollerar att två renderingar till samma kontext återanvänder objektet och bevarar pixelvärdena.

`pnpm --filter @jackbox/drawing-engine test:browser` kör i headless Edge 159 på Windows vid 1920×1080. Varje aktiv mätkörning använder ett nytt motorinstansdokument, 20 uppvärmningsdrag och 100 mätta drag, där varje drag ändrar en liten region före commit och rendering. Tre körningar per lagerantal genomfördes i två separata Edge-processer. Tabellen sammanfattar de sex p95-resultaten; p95-range visar lägsta och högsta körning.

| Lager | Aktiv p50, median | Aktiv p95, median | Aktiv p95, range |
| ---: | ---: | ---: | ---: |
| 1 | 2,65 ms | 7,25 ms | 5,5–8,3 ms |
| 5 | 2,95 ms | 8,35 ms | 3,7–10,7 ms |
| 20 | 2,50 ms | 3,45 ms | 3,3–3,7 ms |

En A/B-baslinje utan `ImageData`-återanvändning kördes med samma 100-provs-harness tre gånger i en separat Edge-process. Dess aktiva p95-ranges var 4,2–6,0 ms (1 lager), 7,6–10,2 ms (5 lager) och 5,5–8,2 ms (20 lager). Efter-versionens sex körningar överlappar baslinjen vid 1 och 5 lager; vid 20 lager ligger de lägre i detta korta prov. Variationen och provets begränsning gör att det inte styrker en generell latensvinst. Den verifierade effekten är att motorn slutar allokera en ny stor `ImageData` vid varje render.

Serien omfattar input, commit och render för små penseldrag, inte kontinuerliga långa drag eller stora ändrade områden. I separata mus-/pekar-/storleksprov varierade bildruteintervallets p95 mellan 16,8 och 33,4 ms; en femlagers mussekvens gav 33,4 ms. Det provet använder statiska visningsöverlägg och är inte ett rent mått på redigerbara lager. Trots stabilare aktiva mätserier är 60 FPS inte verifierat för hela editorn eller på mobil. Renderingen kopierar och presenterar fortfarande hela pixelbufferten.
