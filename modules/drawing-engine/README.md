# Ritmotor · första pennsteget

Lager kan dupliceras och tas bort med befintliga operationer. Duplicering kopierar råpixlar, metadata och lagrets filter i ordning. Kopian placeras ovanför källan med samma namn. Borttagning tar även bort lagrets filter. Låsta lager skyddas och minst ett lager måste finnas kvar. Båda operationerna kan ångras och återspelas. Dokumentet får ha högst tio lager.

Välj `pen`, `brush` eller `eraser` med `setTool`. Penseln har mjuka kanter. Suddgummit tar bort pixlar från ritlagret och visar dokumentets bakgrund. Bredden styrs av valt verktygsvärde. Separat lagerkomposition kan ändra avrundningen för halvtransparenta penndrag på färgad bakgrund jämfört med det första pennprovet.

`@jackbox/drawing-engine/journal` exponerar journalen som ett separat API. Se [lagring och återställning](src/storage/README.md).

Linje, rektangel och ellips förhandsvisas under draget och sparas som en operation vid släpp. Shift snäpper linjer till 45 graders steg och begränsar rektangel och ellips till kvadrat respektive cirkel. Konturerna på rektangel och ellips växer inåt. Fyllning utgår från den valda punkten och ersätter sammanhängande pixlar på ritlagret. Toleransen gäller största skillnaden i någon RGBA-kanal mot startpunkten. Fyllningen körs synkront och stora ytor kan ge märkbar väntetid.

Anropa `createPenDocument(initial)` från `@jackbox/drawing-engine` med ett giltigt `DrawingDocument` på revision noll, ett synligt normalt lager med full opacitet och utan filter. Ange lager-ID och namn i dokumentet så att återspelaren får samma utgångspunkt. Ett ogiltigt startdokument kastar fel före allokering.

Gränssnittet är en delmängd av `DrawingEngine`. Välj penna med `setTool`, skicka normaliserade pekpunkter med `input` och visa med `render` på en lika stor Canvas 2D-yta. Pixelbufferten uppdateras även under pågående drag. En pekare åt gången. Avbrott återställer senaste färdiga bild. Tryck sparas men pennans bredd är fast.

`onCommittedOperation` lämnar en journal till anroparen. Vid uppsläpp delas drag över 512 punkter i delar med gemensamt strokeId. Ångra och gör om pekar på första delens opId. Nytt drag efter ångra bryter grenen. `replay` tar emot ordnade kvitterade operationer utan återsändning. Alla delar krävs för att avsluta draget.

`exportPNG()` exporterar den aktuella synliga lagerkompositionen som PNG-byte. Dolda lager utelämnas och redan tillämpade filter följer med; aktiv tillfällig filterförhandsvisning ändrar inte dokumentets exporterade innehåll. Exporten ändrar inte revision eller historik. Detta är en slutbild, inte ett redigerbart projektformat.

Kör `pnpm build` i roten och sedan `pnpm --filter @jackbox/drawing-engine run check:module`. D01/D03/D04/S02 täcks delvis av byteprov med simulerat Canvas-mål, inklusive 100 ångra/gör om. Inga nya beroenden.

Kärnan beräknar skarpa pennpixlar i dokumentstorlek på CPU och skriver via Canvas 2D. Den behåller punkthistorik i minnet och spelar om vid ångra/gör om. Begränsningar är lång historik, helbildskopia vid render och osparat pågående drag. Nästa steg är verkligt pekprov med mätning, ändrade rutor, lokal journal, kontrollpunkter, hantering av avbruten överföring och fler verktyg enligt [ritplanen](../../docs/DRAWING_ENGINE.md).

## Canvas och pekinmatning

Anropa `bindPenCanvas(canvas, engine)` när ritytan har explicita CSS-mått utan kant eller utfyllnad. Kopplingen skalar visningen efter CSS-mått och pixeltäthet och håller dokumentet i dess ursprungliga upplösning. Anropa `refresh()` efter ändringar utifrån, exempelvis ångra. Anropa `dispose()` när ytan stängs.

Escape avbryter ett pågående drag och släpper pekarinfångningen. Bild och historik återställs till läget före draget. När inget drag pågår lämnas Escape till värden.

Efter `pnpm build` i roten körs `pnpm --filter @jackbox/drawing-engine test:browser`. Provet använder riktig Canvas i Edge på Windows eller Chrome på övriga system. Det täcker mus utanför ytan, avbrott och förlorad pekarinfångning, omskalning, emulerad touch och DPR. Vid DPR-byte i testet begärs omritning uttryckligen eftersom webbläsarens emulering kan utebli från att skicka en ändringshändelse.

Windows, Edge 159.0.4402.55, 1920×1080 och DPR 2. Ett aktivt ritlager kompletterades med 0, 4 eller 19 statiska Canvas-ytor. 90 musrörelser, 60 emulerade touchrörelser och 40 storleksändringar per körning. Synkront ritarbete inklusive slutlig kopiering till visningsytan låg på p50 2,0–2,5 ms och p95 2,4–3,4 ms. Pekinmatning låg på p95 0,1 ms. Intervallet mellan bildrutorna låg på p95 16,7–16,8 ms. Detta är ett kort skrivbordsprov. Fysiska mobiler och flera redigerbara lager behöver egna mätningar.

### Pipett och rensa

`engine.sampleColor({ x, y })` läser den synliga kompositen inklusive eventuell förhandsvisning och returnerar `#rrggbbaa` utan att skapa historik. Koordinaterna 0 och 1 motsvarar första respektive sista pixeln längs varje axel. Motorn avrundar till närmaste pixel och kastar `RangeError` för värden utanför intervallet eller icke-ändliga tal. Ange `"activeLayer"` som andra argument för att läsa det aktiva lagrets filtrerade pixel inklusive eventuell filterförhandsvisning. Pixelns egen alfa bevaras. Lageropacitet, blandningsläge och synlighet påverkar inte provet. Helt transparenta pixlar returneras som `#00000000`. Standardvärdet `"composite"` behåller tidigare beteende.

Gränssnittet ska be om bekräftelse före `engine.clear()`. Anropet rensar dokumentets enda lager till bakgrunden i ett ångrabart steg. Låst lager och pågående drag stoppar rensningen. Journal och återspelning stöder både lagrets id och `composite` som mål i denna enlagersversion.

### Första lagersteget

Motorn stöder dokument med upp till 20 rasterlager i normal blandning. Nya lager får transparenta pixlar och allokeras först när de ritas på eller rensas. `layerCreate` lägger lagret överst; `layerVisibility`, `layerLock`, `layerOpacity`, `layerReorder` och `layerRename` ändrar respektive metadata. Operationerna är committade, revisionskontrollerade och kan ångras, göras om, återspelas och sparas i samma journalformat v1. Kompositionen följer `orderedLayers` nerifrån och upp och blandar varje lager med dess opacitet; dokumentbakgrunden visas när inga pixlar täcker den.

`createPenDocument` returnerar även det lokala UI-tillståndet `getActiveLayer(): LayerId` och `selectLayer(layerId): DrawingResult`. Valet skapar ingen ritoperation. Motorn tillåter att ett dolt lager väljs och ändras; ett avancerat gränssnitt måste därför tydligt visa när det aktiva lagret är dolt. Ett nytt lager blir aktivt. Om ångra tar bort det aktiva lagret väljs ett synligt olåst lager i första hand, och ritverktyget följer det nya valet.

Låsta lager kan inte väljas som aktiva, ritas på, rensas eller ändras med synlighet, opacitet, ordning eller namn. `layerLock` får låsa upp ett lager; motorn kan inte avgöra om anroparen har behörighet att göra det. `applyOperation` tar emot betrodda operationer, så nätverks-/serverlagret måste auktorisera och validera avsändaren enligt kontraktet innan operationen når motorn. `layerReorder.index` är en position i den aktuella bottom-to-top-listan och måste vara inom dokumentets lagerantal; operationen avvisas också om flytten skulle ändra ordningen för ett låst lager.

Flerlagersdokument begränsas tills vidare till normal blandning; blandlägen stöds inte. Ta bort, duplicera, sammanfogning, transformering och filter är ännu inte implementerade. `clear` riktad mot ett lager fungerar; `composite`-rensning avvisas när dokumentet har flera lager. Lager-/pixelfunktionen är endast verifierad lokalt, inte med livesynk, fysisk touch eller 20-lagers arbetsbelastning på mobil.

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

### D05 · Lokala filter (ADR 0007, 0011 och 0013)

Sepia kräver engineVersion 0.3. Den använder en RGB-matris med avrundat och klippt mål före intensitetsblandning. Alfa bevaras. Gråskala fortsätter stödjas från 0.2 och Invert från 0.1. Filterkedjor följer journalordning.

`previewFilter({target: layerId, preset, intensity})` ersätter förhandsvisningen. Tillgängliga förval är `invert`, `grayscale` och `sepia` enligt dokumentets version. Intensiteten är 0–1. `cancelFilterPreview()` återgår till senast sparade filter och `commitFilter()` skapar en ångringsbar `filterApply`. Ett nytt drag eller en godkänd operation avbryter förhandsvisningen. Anropa Canvas-bindningens `refresh()` efter ändring så att flera ändringar samlas till en rendering per bildruta. Ett direkt anrop till `render` eller `sampleColor` beräknar den aktuella bilden synkront.

Invertkedjor använder en uppslagstabell på 256 byte per mållager. Gråskala samplar RGB tillsammans med Rec. 601 och lämnar alfa och råa lagerpixlar oförändrade; dess kedja använder en pixelvis transform. Även framtida drag på lagret visas med filtret. Historik och journal v1 återställer listan från operationer med tom startlista. Lokal ändring på låst lager nekas. Gråskala kräver engineVersion 0.2; gamla dokument kan fortfarande använda Invert. Betrodd återspelning förutsätter behörighetskontroll före motorn. Kompositmål, andra förval, borttagning av enskilda filter och produktgränssnitt återstår.

**Mätning i Edge 159.0.4402.55** på Windows med Intel i7-11700F via `pnpm --filter @jackbox/drawing-engine run test:browser`. Första serien per lagerantal använder en 1920×1080 Canvas med fyllt översta lager och glesa pennmärken i övriga lager. Provet varierar intensiteten och mäter synkron förhandsvisning inklusive rendering efter fem uppvärmningar. Tjugo mätvärden per rad. Pixelavläsning efter förhandsvisning, avbrott och bekräftelse sker utanför mättiden.

| Lager | p50 ms | p95 ms |
| --- | ---: | ---: |
| 1 | 48,9 | 61,8 |
| 5 | 114,0 | 126,0 |
| 20 | 298,8 | 318,6 |

Full omkomposition överskrider tidsbudgeten 16,7 ms vid alla tre lagerantal. Undersök återanvändning av oförändrade lager vid intensitetsändringar och mät igen före en interaktiv panel. Mobilprestanda återstår att verifiera.

#### Uppföljning av invertering på översta synliga lagret

När översta synliga lagret har opacitet 1 kan täckande pixlar skrivas direkt från lagrets råa färgkanaler genom uppslagstabellen. Genomskinliga hål får återanvända föregående komposit endast vid ny intensitet för samma förhandsvisade lager och revision. Ett okänt hål eller en halvtransparent pixel utlöser full omkomposition av hela bilden, även om en del redan skrivits. Metoden kräver ingen extra bildbuffert.

Samma Edge-prov, dator och bildstorlek som ovan. Första anropet mäts separat vid intensitet 0 efter övriga ritprov. Därefter redovisas samma 20 värden efter totalt fem uppvärmningsanrop. Jämförelsen gäller synkron förhandsvisning inklusive Canvas-rendering på ett fyllt ogenomskinligt översta lager.

| Lager | Tidigare p95 ms | Första anrop ms | Ny p50 ms | Ny p95 ms |
| --- | ---: | ---: | ---: | ---: |
| 1 | 61,8 | 11,4 | 10,7 | 13,4 |
| 5 | 126,0 | 14,7 | 10,9 | 13,4 |
| 20 | 318,6 | 12,9 | 9,8 | 13,0 |

Detta fall klarade 16,7 ms i mätningen. Lägre lager, delvis transparenta pixlar, ändrad lageropacitet och uppdatering efter bekräftelse eller avbrott kan fortfarande kräva full omkomposition. Tidsbudgeten för dessa fall är inte verifierad. D05 är fortsatt öppet.

#### Delmätning av ImageData och rendering

`Raster.render` återanvänder ett `ImageData` per Canvas-kontext. Om konstruktorn behåller exakt samma `Uint8ClampedArray` som kompositen utgår kopieringen av 7,91 MiB per anrop vid 1920×1080. Saknad konstruktor, undantag eller annan array ger en separat bildbuffert med `data.set`. Edge-provet jämför återgivna RGBA-byte efter upprepade renderingar, rensning och växling mellan två kontexter. Det provar även konstruktorer som kastar fel eller gör en kopia.

En körning före och en efter i Edge 159.0.4402.55 på samma dator som ovan. Första serien per lagerantal varierar intensiteten från 0 till 1 på översta lagret i 1920×1080. Ogenomskinlig fyllning använder 20 uppvärmningar och 200 mätningar. För fem lager mäts även fyllning med alfa 128 efter fem uppvärmningar och 20 mätningar. Övriga lager innehåller glesa pennmärken. Siffrorna avser synkront arbete per anrop i ms, utan skärmpresentation eller pixelavläsning. Första anropet särredovisas.

| Fall | Variant | Första | Validering p95 | Uppslag och komposition p95 | ImageData och kopiering p95 | putImageData p95 | Total p50 | Total p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 lager | Före | 11,1 | 0,3 | 14,6 | 1,2 | 1,4 | 11,7 | 16,5 |
| 1 lager | Delad | 18,0 | 0,2 | 13,3 | 0,0 | 1,2 | 8,7 | 14,4 |
| 5 lager | Före | 11,7 | 0,2 | 17,0 | 1,3 | 1,5 | 11,9 | 19,1 |
| 5 lager | Delad | 11,4 | 0,2 | 15,8 | 0,1 | 1,4 | 11,9 | 16,9 |
| 20 lager | Före | 30,8 | 0,2 | 21,0 | 1,2 | 1,4 | 15,7 | 22,9 |
| 20 lager | Delad | 12,8 | 0,2 | 19,0 | 0,0 | 1,5 | 14,8 | 20,5 |
| 5 lager, alfa 128 | Före | 149,8 | 0,2 | 219,0 | 1,2 | 2,4 | 155,4 | 220,8 |
| 5 lager, alfa 128 | Delad | 97,4 | 0,2 | 96,7 | 0,0 | 0,9 | 80,3 | 97,6 |

Delstegens percentiler beräknas separat. 0,0 ligger under klockans upplösning. Delad buffert tar bort den explicita kopieringen i Edge. Variationen i den oförändrade kompositionen är betydligt större än kopieringstiden och kan inte tillskrivas ändringen. Komposition vid halvtransparens är fortsatt den största flaskhalsen. D05 är öppet och stabila 16,7 ms har inte verifierats.

#### Återanvändning av opakt underlag vid invertering

För ett översta synligt lager med opacitet 1 kan målpixlarna ha valfri alfa när bakgrunden är opak och varje bidrag under målet är helt täckande eller genomskinligt. Då lagras bakgrund och synliga underlager med sina filter i kompositens befintliga separata råbuffert. Övre lagret blandas med dessa oförändrade färgkanaler för varje intensitet. Ingen extra bildbuffert behövs. Ett nytt mål eller en avbruten förhandsvisning, inklusive drag och revisionsändringar, gör att underlaget måste beräknas på nytt. Halvtransparent bakgrund, mellanliggande opacitet eller blandad pixelalfa under målet kräver den fullständiga beräkningen för att undvika avrundning av mellanresultat.

Differentialprovet jämför RGBA-byte för 256 × 256 kombinationer av alfavärden och kanalvärden vid fem intensiteter mot ordinarie komposition. Separata prov kontrollerar ändringar av lagerinnehåll, synlighet, opacitet, ordning, historik och avbrott.

Före och efter med samma Edge 159.0.4402.55 och 1920×1080 som ovan. En körning per version med 200 mätningar efter 20 uppvärmningar för opaka målpixlar och 20 efter fem uppvärmningar för alfa 128. Tabellen anger synkron förhandsvisning inklusive rendering i ms. Max avser serien efter uppvärmning.

| Lager och mål | Före p50 / p95 / max | Efter p50 / p95 / max | Första anrop före / efter |
| --- | ---: | ---: | ---: |
| 1 opakt | 12,1 / 17,6 / 21,8 | 9,6 / 17,3 / 22,4 | 17,1 / 22,7 |
| 5 opakt | 10,1 / 18,9 / 21,9 | 11,9 / 17,8 / 22,6 | 8,9 / 9,0 |
| 20 opakt | 15,0 / 25,0 / 29,7 | 17,3 / 24,7 / 28,2 | 19,2 / 17,2 |
| 5 med alfa 128 | 92,6 / 147,6 / 173,0 | 20,8 / 22,7 / 35,8 | 99,3 / 52,7 |

Den tydligaste vinsten gäller det halvtransparenta målet i detta prov. Första anropet behöver läsa underlagren. Variationen i den opaka serien ger inget stöd för en generell förbättring där. Samtliga p95 överstiger 16,7 ms. D05 är fortsatt öppet.

#### Oberoende kontroll efter integration i `42c9469`

Samordnaren körde samma Edge 159-prov i 1920×1080 efter integrationen. Med fem lager och alfa 128 tog första förhandsvisningen 65,9 ms. De 20 mätningarna efter uppvärmning gav p50 30,2 ms och p95 38,6 ms, jämfört med p95 22,7 ms i den tidigare utvecklingskörningen. För opaka mål blev p95 18,5 ms med ett lager, 19,0 ms med fem lager och 23,5 ms med tjugo lager.

Körningarna redovisas separat eftersom tiderna varierar. Samtliga p95 i kontrollen översteg 16,7 ms. **D05 är fortsatt öppet.**

#### Förhandsvisning mellan synliga lager

När det finns synliga raster både under och över filtermålet kan motorn återanvända bilden av de undre lagren vid nya intensiteter. Samma krav på opak bakgrund, heltäckande färg eller hål i underlagren gäller som för översta lagret. Lagrets sparade färgtabell används innan färgen hamnar i underlaget. Den ordinarie blandningsberäkningen fortsätter från målet genom alla överliggande lager med samma operationsordning och slutavrundning. Ingen extra bildbuffert behövs. Nedersta lagret har inget att återanvända. Ett underlag med delvis genomskinliga bidrag kräver fortsatt full beräkning.

Pixelprovet jämför lokala förhandsvisningar med återspelade dokument och bekräftade filter längst ned, i mitten och överst. Det omfattar hål, alfavärdena 0, 1, 127, 128, 254 och 255, ändrad opacitet, sparat filter, målbyte, avbrott, omordning och ångra/gör om.

Edge 159.0.4402.55 vid 1920×1080 med fem lager. Det fyllda lagret med alfa 128 flyttades från toppen till plats tre nedifrån. Två lager med glesa pennmärken hamnade under målet och två över. En körning före ändringen och tre efter, med fem uppvärmningar och 20 mätningar per körning. Max avser serien efter uppvärmning. Alla tider gäller synkron förhandsvisning inklusive rendering i ms.

| Mittenlager | Första anrop | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| Före | 115,3 | 87,5 | 94,1 | 94,1 |
| Efter, utvecklingskörning | 107,8 | 68,5 | 78,2 | 78,5 |
| Efter, samordnarens första kontroll | – | – | 135,6 | – |
| Efter, samordnarens andra kontroll | 122,0 | 78,9 | 116,3 | 129,7 |

Streck markerar värden som inte rapporterats. Med oförändrat prov varierade p95 efter ändringen mellan 78,2 och 135,6 ms. Båda kontrollkörningarna översteg den enda baslinjens p95 på 94,1 ms. Resultaten visar ingen stabil prestandavinst. Varje intensitetsändring bearbetar fortfarande hela målet och lagren ovanför. Samtliga p95 ligger långt över 16,7 ms. **D05 är fortsatt öppet.**

#### Förenklad blandning över opak bakgrund

När bakgrunden eller det återanvända underlaget är helt opakt är utgående alfa exakt 1 efter varje lager. `Raster.recompose` hoppar då över beräkningen av nästa alfa och divisionerna med 1. Färgkanalerna avrundas först när den sista blandningen är färdig. Delvis eller helt transparent bakgrund använder fortsatt den allmänna beräkningen.

Differentialprovet jämför en opak bakgrund och ett återanvänt opakt underlag med en transparent yta där samma opaka färg läggs som bottenlager. Det omfattar samtliga 256 × 256 kombinationer av alfa och kanalvärde, åtta opaciteter, två lagerordningar och en kedja av två filter. Ett separat prov kontrollerar avrundning till närmaste jämna byte vid exakt halva värden samt alfa över delvis transparent bakgrund.

Samma Edge 159.0.4402.55 och 1920×1080 med fem lager och fyllning med alfa 128 som i föregående mätning. En körning per version, fem uppvärmningar och 20 mätningar per fall i ms. Max avser serien efter uppvärmning.

| Filtermål | Före p50 / p95 / max | Efter p50 / p95 / max | Första anrop före / efter |
| --- | ---: | ---: | ---: |
| Mitten | 85,1 / 138,6 / 154,0 | 61,0 / 75,2 / 97,3 | 140,0 / 96,8 |
| Överst | 16,3 / 34,2 / 37,2 | 16,8 / 17,9 / 18,9 | 40,4 / 62,9 |

Mittenlagret använder den ändrade beräkningen. Översta lagret använder en separat oförändrad väg och visar också stor variation i p95. En körning per version visar ingen stabil prestandavinst. Båda p95 efter ändringen överskrider 16,7 ms. **D05 är fortsatt öppet.**

#### Oberoende kontroll efter integration i `c323bfe`

Samordnaren upprepade provet i en separat Edge-körning med fem lager och alfa 128 vid 1920×1080. Varje serie omfattade 20 mätningar efter uppvärmning. Alla tider anges i ms.

| Filtermål | Första anrop | p50 | p95 |
| --- | ---: | ---: | ---: |
| Mitten | 82,6 | 61,9 | 68,4 |
| Överst | 53,1 | 17,6 | 19,2 |

Båda p95 översteg målet på 16,7 ms. Variationen mellan körningarna gör att en stabil prestandavinst fortfarande inte är verifierad. **D05 är fortsatt öppet.**

#### Opacitet under 1 i översta lagret

Förhandsvisning på det översta synliga rastret återanvänder nu också ett exakt opakt underlag vid lageropacitet under 1. Den vanliga blandningen räknar in både målpixelns alfa och lageropaciteten. Vägen för opacitet 1 är oförändrad. Om underlaget innehåller delvis genomskinliga bidrag eller bakgrunden har alfa under 255 används full omkomposition.

Pixelprovet jämför flera intensiteter med bekräftat filter och ångra vid opacitet 0, 0,42, 0,5 och 1. Det omfattar hål, målpixlar med alfa 128, ett tomt lager ovanför, en opak bas och fall där underlaget kräver full beräkning.

Edge 159.0.4402.55 vid 1920×1080 med fem lager. Det översta lagret hade fyllning med alfa 128 och lageropacitet 0,5 ovanför fyra lager med glesa pennmärken. Samordnaren upprepade provet en gång efter integrationen i `5fe5c3b`. Varje serie omfattade fem uppvärmningar och 20 mätningar. Alla tider gäller synkron förhandsvisning inklusive rendering i ms. Max avser serien efter uppvärmning.

| Topplager med opacitet 0,5 | Första anrop | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| Före | 103,9 | 93,4 | 109,5 | 113,7 |
| Efter, utvecklingskörning | 78,5 | 49,2 | 58,2 | 59,9 |
| Efter, samordnarens kontroll | 78,4 | 43,4 | 48,9 | 52,2 |

Båda eftermätningarna gav kortare tider än den enda baslinjekörningen. En stabil vinst mellan körningar är inte verifierad. Samtliga p95 översteg 16,7 ms. **D05 är fortsatt öppet.**

#### Uppslag vid enhetlig alfa på översta lagret med opacitet 1

Den sista blandningen kan använda en tabell om hela översta rastret har **ett enda alfavärde mellan 1 och 254**, lageropaciteten är 1 och underlaget kan återanvändas exakt. Motorn kontrollerar alfakanalen när den förbereder underlaget. Ett avvikande värde ger direkt beräkning under resten av förhandsvisningen. Tabellen innehåller alla 256 × 256 kombinationer av filtrerad färgkanal och underlagets kanal. Varje dokument använder högst en sådan tabell på 64 KiB. Samma minne fylls på nytt när ett annat enhetligt alfavärde behövs. Mellanlager beräknas fortsatt med flyttal eftersom ett avrundat mellanresultat kan ge fel byte i sista lagret.

Mikroprovet i Node använde 1920×1080, tio uppvärmningar och 40 mätningar per variant i växlande ordning. Val av tabell per pixel ökade medianen från 15,44 till 18,66 ms på jämn fyllning. Med enhetlig alfa känd före loopen gav ett separat prov median 10,79 ms med uppslag och 16,65 ms med direkt beräkning. Regressionstesterna jämför samtliga bytepar vid 256 alfavärden och exakt 0,5, inklusive avrundning till jämnt byte. De provar också 2, 16, 17 och 256 olika alfavärden i samma lager och att tabellminnet återanvänds.

För att upprepa Edge-jämförelsen, sätt miljövariabeln `D05_BLEND_AB=1` inför `pnpm --filter @jackbox/drawing-engine run test:browser`. Läs `blendReport` för fem lager. Det översta lagret är fyllt med alfa 128 vid 1920×1080. I varje separat Edge-process körs direkt beräkning och uppslag på samma dokument i ordningen A, B, B, A, A, B. Varje serie har fem uppvärmningar och 100 mätningar. Första anropet ingår i uppvärmningen. Tabellen visar intervall över tre serier för varje variant i ms.

| Edge 159.0.4402.55 | Variant | Första anrop | p50 | p95 | Max |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | A direkt | 64,9–79,2 | 21,7–24,3 | 42,5–54,6 | 53,5–69,9 |
| 1 | B uppslag | 36,6–69,7 | 11,8–17,0 | 22,3–36,9 | 41,6–65,4 |
| 2 | A direkt | 37,0–58,2 | 23,6–26,1 | 32,1–34,8 | 38,3–40,5 |
| 2 | B uppslag | 29,0–53,3 | 12,3–16,8 | 14,1–34,6 | 15,9–51,5 |

Mätningen kontrollerar att varje serie anropar `Raster.prepareUniformBlend` (tidigare `prepare`) exakt en gång och använder rätt väg i alla 105 bilder, även vid intensitet 0 som ger en identitetstabell för färgkanalerna. A tvingar fram direkt beräkning. B kräver att blandningstabellen används. Förberedelsen kan ta mindre tid än mätupplösningen. Vid avbrott, målbyte eller ny revision måste nästa förhandsvisning kontrollera alfakanalen på nytt. Ett pixelprov jämför med separat återspelning när alfa växlar mellan 128 och 64, även efter omordning, ångra och gör om.

Separat fyllning av tabellen vid 100 alfavärden tog p50 0,2 ms, p95 0,3–0,5 ms och maximalt 1,4 ms. Kontroll av hela alfakanalen inklusive första tabellen tog 4,9–5,3 ms. Förnyad kontroll när samma tabell kunde användas tog 1,3–1,7 ms. Första anropet omfattar även sammansättning av underlaget.

I den första Edge-körningen pågick även andra modulkontroller under delar av körningen. Den andra körningen startades efter att dessa hade avslutats. Uppslag gav lägre median i båda körningarna men bara en av sex uppslagsserier klarade p95 16,7 ms. I den andra körningen var högsta enskilda tid med uppslag 51,5 ms mot 40,5 ms med direkt beräkning. Ingen stabil förbättring av de långsammaste bilderna är verifierad. Mätningen avser synkront arbete inklusive Canvas-rendering. **D05 är fortsatt öppet.**

#### Samordnarens separata kontroll efter integrationen

Samordnaren körde `D05_BLEND_AB=1` i Edge 159 på samma femlagersdokument vid 1920×1080. Provet gäller enbart det översta lagret med opacitet 1, enhetlig pixelalfa 128 och ett exakt opakt underlag. Alla 105 bilder per serie använde den avsedda beräkningsvägen. Tabellen grupperar de tre serierna per variant. Tiderna anges i ms och omfattar fem uppvärmningar följda av 100 mätningar per serie. Första anropet och tiden för att förbereda uppslag redovisas separat från percentilerna.

| Variant | Serie | Första anrop | Förberedelse av uppslag | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A direkt | 1 | 41,1 | – | 18,4 | 21,9 | 26,7 |
| A direkt | 2 | 31,6 | – | 18,2 | 21,5 | 25,4 |
| A direkt | 3 | 32,9 | – | 17,7 | 22,1 | 27,4 |
| B uppslag | 1 | 32,5 | 2,9 | 12,2 | 15,3 | 16,2 |
| B uppslag | 2 | 31,2 | 1,4 | 12,4 | 14,0 | 15,7 |
| B uppslag | 3 | 26,4 | 1,2 | 12,1 | 14,6 | 15,9 |

Alla tre uppslagsserier klarade p95-målet på 16,7 ms i denna körning. Första anropet tog längre tid i samtliga serier. Tidigare körningar visar variation och resultatet kan inte överföras till varierande alfa, andra lageropaciteter, lägre filtermål eller mobil. **D05 är fortsatt öppet.**

#### Uppslag vid lageropacitet mellan 0 och 1

Även vid lägre opacitet kan det översta synliga rastret använda samma 64 KiB-tabell om alla pixlar har samma alfa 1–255 och underlaget är exakt opakt. Motorn identifierar tabellen med både alfabyten och opaciteten utan avrundning. Den beräknar blandningskoefficienten som `(alphaByte / 255) * opacity`. Vid opacitet 0, olika alfavärden eller olämpligt underlag används fortsatt vanlig sammansättning. Mellanlager behåller flyttal fram till slutlig avrundning.

Byteproven täcker alfa 1, 64, 128, 254 och 255 samt opaciteter på båda sidor om avrundningsgränser. Motorprovet jämför varje förhandsvisad pixel med en separat återspelning vid opacitet 0, 0,42, 0,5 och 1 för enhetlig alfa 128 och 255 samt blandad alfa. Det omfattar avbrott, bekräftelse, ångra, tomt och halvtransparent lager ovanför samt ändringar av opacitet.

Sätt `D05_BLEND_AB=half` inför `pnpm --filter @jackbox/drawing-engine run test:browser`. Edge 159.0.4402.55 körde jämförelsen i 1920×1080 med enhetlig alfa 128 och lageropacitet 0,5 på översta lagret. Underlagren hade glesa, opaka pennmärken. A använder ordinarie blandning över det sparade opaka underlaget. B använder uppslag. Samma dokument per lagerantal användes i ordningen A, B, B, A, A, B. Provet kontrollerade beräkningsvägen för fem uppvärmningar och 100 mätningar per serie. Tabellen visar intervall över tre serier per variant i ms. Förberedelsen ingår i första anropet och omfattar alfakontroll samt eventuell fyllning av tabellen. Första anropet ingår i uppvärmningen.

| Lager | Variant | Förberedelse | Första anrop | p50 | p95 | Max |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | A direkt | – | 48,3–61,9 | 50,1–50,8 | 55,4–80,0 | 62,2–105,0 |
| 1 | B uppslag | 1,3–1,4 | 12,9–13,9 | 11,9–12,7 | 13,7–14,8 | 15,7–17,3 |
| 5 | A direkt | – | 64,4–66,5 | 47,3–48,4 | 54,9–79,1 | 65,6–101,5 |
| 5 | B uppslag | 1,3–5,2 | 27,3–32,0 | 11,7–12,0 | 13,2–15,0 | 13,7–16,3 |
| 20 | A direkt | – | 108,7–128,6 | 47,6–53,2 | 54,8–83,8 | 57,8–103,3 |
| 20 | B uppslag | 1,2–1,9 | 78,6–81,5 | 12,5–13,7 | 15,1–16,0 | 16,3–27,0 |

I denna Edge-körning klarade alla nio uppslagsserier p95 på 16,7 ms efter uppvärmning. Första anropet med 20 lager tog 78,6–81,5 ms inklusive uppbyggnad av underlaget. Enskilda mätningar efter uppvärmning tog upp till 27,0 ms. Resultaten gäller enbart detta fall på dator. **D05 är fortsatt öppet.**

#### Oberoende kontroll av lageropacitet 0,5 efter integrationen i `40a059c`

Samordnaren körde `D05_BLEND_AB=half` separat i Edge på huvudgrenen med samma enhetliga alfa 128 på översta lagret och opakt underlag. Varje intervall omfattar tre serier med fem uppvärmningar och 100 mätningar per serie. Alla tider anges i ms. Förberedelsen av uppslag ingår i första anropet.

| Lager | A direkt p95 | B uppslag p95 | Första anrop A | Första anrop B | Förberedelse B |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 61,0–62,3 | 15,8–16,8 | 53,6–73,4 | 16,3–20,5 | 1,5–4,1 |
| 5 | 55,9–60,0 | 14,4–15,9 | 60,4–78,3 | 27,0–36,8 | 1,3–6,8 |
| 20 | 51,0–56,1 | 13,8–15,4 | 111,0–121,6 | 74,5–84,1 | 1,3–1,8 |

Uppslag gav lägre p95 än direkt beräkning vid alla tre lagerantal. En uppslagsserie med ett lager nådde 16,8 ms och överskred därmed målet på 16,7 ms. Första anropet överskred målet i samtliga serier med fem och tjugo lager. **D05 är fortsatt öppet.**

Samordnarens `pnpm check` passerade med 69 godkända ritmotortester. Webbens separata Edge-prov passerade 11 av 11 tester.

#### Förberett underlag vid ordinarie helrendering

När flera synliga raster behöver renderas i sin helhet kan motorn först lägga de undre lagren i kompositens befintliga råbuffert och därefter blanda översta lagret en gång. Första förhandsvisningen kan återanvända underlaget om revision och översta raster är oförändrade. Ett lager med tidigare blandad alfa markeras konservativt tills det rensas. Då undviks försöket att förbereda underlaget vid ordinarie rendering, även om pixlarna senare målats över. Transparent bakgrund, delvis genomskinliga underlager eller opacitet mellan 0 och 1 i underlaget kräver fortsatt vanlig sammansättning.

Varje godkänd operation, återställning eller delrendering gör det förberedda underlaget ogiltigt. Små ändringar räknas fortfarande om inom ändrad yta. Utan mellanliggande helrendering måste nästa förhandsvisning själv bygga underlaget. Ett separat prov på 64×64 pixlar räknade en helrendering, noll extra omkompositioner för en oförändrad bild och 100 begränsade uppdateringar på högst 3×3 pixlar för 100 små drag växelvis på två lager. Ett annat prov kontrollerar att första förhandsvisningen återanvänder underlaget utan ny genomgång.

Sätt `D05_BLEND_AB=prefix` före `pnpm --filter @jackbox/drawing-engine run test:browser`. Se `blendReport`. Edge 159.0.4402.55 körde 1920×1080 med enhetlig alfa 128 och lageropacitet 0,5 överst samt glesa, opaka märken under. Tabellen visar intervall över tre serier i ms per version och lagerantal. Varje serie började med en ordinarie helrendering efter opacitetsändring eller avbruten förhandsvisning. Första förhandsvisningen mättes därefter separat och ingår i fem uppvärmningar före 100 mätningar. Aktivt drag avser ett separat prov med 20 uppvärmningar och 100 små penndrag inklusive bekräftelse och rendering per serie.

Före avser motorkoden i `302bb4d` med samma mätprov som efter i `10a033d`. Baslinjen kördes först och den ändrade versionen därefter. Körordningen växlades aldrig, så belastnings- och ordningseffekter kan påverka jämförelsen. Enlagersfallet är en kontroll eftersom förberedelsen kräver minst två synliga lager.

| Lager | Version | Ordinarie helrendering | Första förhandsvisning | Varm p50 | Varm p95 | Aktivt drag p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | Före | 45,0–56,0 | 15,2–17,4 | 13,8–16,2 | 16,3–26,7 | 1,9–7,0 |
| 1 | Efter | 43,8–56,9 | 13,6–16,4 | 12,7–13,6 | 14,6–15,4 | 2,0–7,3 |
| 5 | Före | 90,0–132,2 | 30,9–44,8 | 13,8–15,6 | 18,5–21,1 | 1,8–7,2 |
| 5 | Efter | 64,7–86,5 | 13,9–19,5 | 13,5–13,9 | 15,8–16,8 | 1,8–7,5 |
| 20 | Före | 390,0–395,8 | 80,1–93,7 | 13,3–13,5 | 15,2–16,9 | 1,8–2,0 |
| 20 | Efter | 116,0–122,2 | 15,2–15,7 | 13,6–14,8 | 15,4–21,9 | 1,8–2,1 |

**Ordinarie helrendering ligger fortfarande över 16,7 ms.** Med 20 lager tog den 116,0–122,2 ms efter ändringen. Den första förhandsvisningen därefter tog 15,2–15,7 ms. De korta dragen låg inom tidsbudgeten både före och efter. Enstaka serier av varma förhandsvisningar överskred p95-målet. En körning per version på dator räcker inte för att verifiera stabil prestanda eller mobil. **D05 är fortsatt öppet.**

#### Kostnad för ordinarie helrendering med 20 lager

Sätt `D05_PROFILE=1` före `pnpm --filter @jackbox/drawing-engine run test:browser`. Provet kör `cacheOpaqueBase`, `recompose` och `render` var för sig på 1920×1080 med vit bakgrund och ett heltäckande topplager med alfa 128 och lageropacitet 0,5. De 19 undre lagren är antingen tomma, märkta med en opak pixel per använt lager eller helt fyllda med opak färg. Inget underlager har filter. Publicering omfattar synkron tid genom `putImageData`. GPU-arbete efter anropet, inmatning, dokumentlogik, skapande av lager och kontrollavläsning ingår inte. Edge 159.0.4402.55 körde baslinjen `fe0e79e` först, sedan ändringen med samma prov. Varje fall har tre uppvärmningar och 20 mätningar. Alla tider är p50/p95 i ms. Separata percentiler kan inte summeras.

Baslinjen kördes med oförändrad motorkod från `fe0e79e` och enbart de nya mätändringarna i `tests/browser.ts` och `tests/fixture.ts` lokalt tillagda. Samma prov kördes sedan oförändrat med den optimerade motorn och ingår i `4cf0a07`.

| Underlager | Version | Underlag | Topplager | Publicering | Totalt |
| --- | --- | ---: | ---: | ---: | ---: |
| 19 tomma | Före | 0,4/0,5 | 43,8/48,7 | 0,9/1,1 | 44,7/49,9 |
| 1 märkt | Före | 3,4/4,2 | 44,4/49,3 | 0,7/1,2 | 48,6/53,2 |
| 19 märkta | Före | 61,8/67,5 | 43,2/51,6 | 1,1/1,4 | 107,8/114,7 |
| 19 fyllda | Före | 180,7/245,5 | 43,5/62,0 | 0,9/1,2 | 225,4/286,8 |
| 19 tomma | Efter | 0,3/0,4 | 45,0/52,7 | 0,9/1,4 | 46,3/54,0 |
| 1 märkt | Efter | 0,3/0,5 | 44,9/47,6 | 0,7/0,9 | 45,9/48,8 |
| 19 märkta | Efter | 0,3/0,5 | 44,4/47,0 | 1,0/1,3 | 45,8/48,3 |
| 19 fyllda | Efter | 100,2/105,5 | 44,8/49,4 | 1,0/1,4 | 146,2/152,2 |

Två tal per raster håller reda på första och sista skrivna positionen sedan rensning. Ett känt intervall på högst halva bufferten begränsar sökningen. Utspridda märken kan fortfarande kräva full genomgång. Radering krymper aldrig intervallet. Kopiering tar med gränserna och sammanslagning antar hela bildytan. Vid opak källa utan filter kopieras alla fyra kanaler som ett ord genom vyer på befintliga buffertar. Filtrerade färger slås fortfarande upp kanalvis. Delvis transparenta pixlar i underlaget kräver den vanliga kompositionen.

Första försöket med enbart intervall gav 313,1/352,8 ms totalt för 19 fyllda lager och förkastades. Slutversionen minskade tiden i både det glesa och det fyllda fallet. Kontrollen med tomma lager varierade uppåt. En serie per version utan växlande körordning räcker inte för stabila slutsatser om små skillnader. Filtrerade underlager, reservvägens prestanda och mobila enheter mättes inte här. **D05 är fortsatt öppet.** Nästa avsnitt prövar samma blandningstabell som i förhandsvisningen vid ordinarie helrendering.

#### Blandningstabellen vid ordinarie helrendering

När ett opakt underlag har förberetts kan sista synliga lagret använda dokumentets befintliga blandningstabell på 64 KiB. En fyllning som ersatt varje pixel bevisar att alfan är enhetlig. Kopiering tar med beviset. Rensning, delfyllning, drag och sammanslagning gör det ogiltigt. Motorn bygger om tabellen när pixelalfa eller lageropacitet ändrats. Vid okänd alfa eller helt opak källa används samma aritmetik per pixel som i förhandsvisningen med lageropaciteten inräknad. Om underlaget inte kan förberedas används ordinarie omkomposition. Ingen extra bildbuffert behövs. Ett privat, helfyllt lager kan användas utan alfaskanning. Om en helfylld buffert har exponerats granskas alfan innan tabellen får användas.

Ett första försök med skanning före tabellval kunde kosta 4,9 ms extra vid en sen avvikelse och förkastades. För slutversionen, sätt `D05_PROFILE=top` före `pnpm --filter @jackbox/drawing-engine run test:browser`. A är den tidigare kompositionen med `recompose` och B använder `composeTop` på samma raster och Canvas. Båda inkluderar underlag, topplager och publicering. B inkluderar eventuell tabellförberedelse. Första A körs alltid före första B med ny tabellcache. Efter ytterligare fyra uppvärmningar per väg mäts 20 par med växlande körordning. Inmatning, dokumentlogik, kontrollavläsning och asynkront GPU-arbete ingår inte.

Edge 159.0.4402.55 körde 1920×1080 med 19 märkta underlager och ett heltäckande topplager med alfa 128 och opacitet 0,5 om inget annat anges. Filterfallet använder full invertering. Växlande opacitet är 0,42 och 0,5. Blandad alfa har ett hål i andra eller sista pixeln. Täta fall har 19 fyllda underlager. Den opaka kontrollen har dessutom alfa 255 och opacitet 1 överst. Alla tider i ms. Streck betyder att tabellförberedelsen aldrig anropades.

| Fall | Första A/B | Förberedelse första B | Varm A p50/p95 | Varm B p50/p95 | Varm förberedelse p50/p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Glesa underlager | 64,8/17,2 | 1,9 | 49,7/55,8 | 13,8/16,1 | 0,0/0,0 |
| Filter | 53,5/13,0 | 0,4 | 52,0/55,7 | 12,6/14,7 | 0,0/0,0 |
| Växlande opacitet | 49,2/13,6 | 0,4 | 49,1/53,7 | 12,7/15,3 | 0,1/0,2 |
| Tidigt hål | 50,9/22,4 | – | 48,3/57,4 | 18,9/24,3 | – |
| Sent hål | 46,2/18,2 | – | 49,1/53,2 | 19,3/22,3 | – |
| Täta underlager | 188,2/141,9 | 0,2 | 151,7/161,6 | 117,3/125,6 | 0,0/0,0 |
| Tät opak kontroll | 150,4/129,2 | 0,0 | 154,3/166,7 | 122,9/155,4 | 0,0/0,0 |

Räknare verifierade 25 tabellkörningar i varje berättigat fall och 25 aritmetiska körningar i varje reservfall. Nolltider kan bero på mätupplösningen. I den här serien sjönk p95 för samtliga fall. Blandad alfa och täta underlager överskrider fortfarande 16,7 ms. Första bilden vid glesa underlager tog 17,2 ms. En serie på dator räcker inte för att verifiera stabil prestanda eller mobil. **D05 är fortsatt öppet.**

#### Förhandsvisning av mellanlager med glesa överlager

När ett exakt opakt underlag redan finns använder motorn de överliggande lagrens första och sista skrivna position för att avgränsa ett sammanhängande radintervall. Om intervallet täcker högst halva höjden beräknas först målskiktet som om det låg överst. Sedan beräknas hela intervallet på nytt från det råa underlaget med målet och samtliga lager ovanför i ordinarie ordning. Avrundade mellanresultat läses aldrig tillbaka. Om gränserna är okända eller intervallet bredare används full omkomposition. Ingen extra bildbuffert behövs.

Sätt `D05_PROFILE=middle` före `pnpm --filter @jackbox/drawing-engine run test:browser`. A kör tidigare `recompose` och B kör `composeMiddle`. Edge 159.0.4402.55 körde 1920×1080 med vitt underlag, fyllt mål med alfa 128 och lageropacitet 1. Fem lager har två lager under och två över målet. Tjugo lager har tio under och nio över. Glesa lager har ett opakt märke var på samma rad. Utspridda märken ligger på första och sista raden. I det täta provet är alla nio överlager och nedersta lagret fyllda. Kontrollraden för ordinarie helrendering använder samma oförändrade kod i båda fallen med 19 fyllda underlager och ett topplager med opacitet 0,5.

Första A körs före första B och inkluderar uppbyggnad av underlaget för båda. Efter fyra ytterligare uppvärmningar mäts 20 par med växlande körordning och förberäknade filtertabeller för intensitet 0,5 och 1. Varma förhandsvisningar återanvänder underlaget. Kontrollraden för helrendering bygger om underlaget varje gång. Tiderna i ms inkluderar synkron publicering till Canvas. Dokumentlogik, kontrollavläsning och asynkront GPU-arbete ingår inte.

| Fall | Första A/B | Varm A p50/p95 | Varm B p50/p95 | Max A/B |
| --- | ---: | ---: | ---: | ---: |
| 5 glesa | 114,9/18,6 | 114,5/138,2 | 17,7/26,1 | 164,0/27,5 |
| 20 glesa | 335,1/27,4 | 196,0/210,0 | 13,3/15,0 | 219,7/15,3 |
| 20 utspridda | 194,3/190,8 | 199,7/211,8 | 197,8/205,1 | 227,7/210,2 |
| 20 täta | 333,2/317,5 | 324,9/342,6 | 318,1/334,0 | 343,3/347,4 |
| 20 ordinarie helrendering | 124,0/105,9 | 116,9/131,2 | 115,9/127,9 | 133,8/128,2 |

Räknare bekräftade avgränsad omkomposition i samtliga 25 glesa B-körningar per lagerantal och full omkomposition i varje utspritt och tätt fall. Median och p95 ökade inte i de täta kontrollerna, men högsta värdet för täta överlager steg 4,1 ms. En serie per fall räcker inte för att fastställa små skillnader eller jämföra belastningen mellan fem och tjugo lager. **D05 är fortsatt öppet.** Bara varm förhandsvisning med 20 glesa lager klarade p95 på 16,7 ms i denna serie.

#### Separata radintervall och heltäckande lager över filtermålet

Från basen `815c167` använder mellanlagrets förhandsvisning samma skrivgränser som tidigare men slår bara ihop överlappande eller angränsande intervall. Vid högst halva höjden sammanlagt beräknas de berörda raderna från det råa underlaget i ursprunglig lagerordning. Varje lager ger högst ett intervall. Två avlägsna märken på samma lager kan alltså fortfarande kräva full omkomposition.

Om ett synligt lager strikt ovanför målet har en bevisad helfyllning med alfa 255 och opacitet 1 blir bidraget från varje lägre lager noll. Motorn börjar då vid det högsta sådana lagret och behåller dess RGB-filter och samtliga lager ovanför. Ett ofiltrerat heltäckande lager allra överst kopieras direkt. Suddning och andra redigeringar upphäver fyllningsbeviset. Inga nya bildbuffertar eller beständiga metadata behövs.

Kör `D05_PROFILE=middle` som ovan. A är fortfarande full omkomposition av målet och alla överlager. I de glesa fallen var den tidigare motorn redan avgränsad, så dessa rader jämför med full omkomposition och visar inte ändringens egen vinst. I de utspridda och täta fallen valde tidigare motorn full omkomposition. I kontrollen för ordinarie helrendering använder A och B samma kod. Det filtrerade fallet har ett heltäckande inverterat lager näst överst med ett märke i lagret ovanför. Den halvtransparenta kontrollen har nio fyllda överlager med alfa 128.

Edge 159.0.4402.55, 1920×1080, tider i ms. Första A kördes före första B, därefter fyra uppvärmningspar och 20 uppmätta par med växlande ordning. Både A och B inkluderar publicering till Canvas. Siffrorna avser den slutliga versionen.

| Fall | Första A/B | Varm A p50/p95 | Varm B p50/p95 | Max A/B |
| --- | ---: | ---: | ---: | ---: |
| 5 glesa | 73,2/14,4 | 63,2/73,6 | 10,8/11,1 | 75,9/11,3 |
| 20 glesa | 149,3/11,3 | 150,5/153,8 | 10,8/14,9 | 159,2/19,0 |
| 20 utspridda | 149,3/11,5 | 149,4/152,4 | 10,9/11,1 | 153,1/11,7 |
| 20 täta opaka | 260,8/8,6 | 256,5/264,2 | 1,2/1,5 | 278,1/1,5 |
| 20 med filtrerad täckning | 178,6/16,3 | 173,3/176,3 | 15,8/16,0 | 177,2/16,5 |
| 20 täta halvtransparenta | 266,8/267,2 | 262,6/271,6 | 264,2/266,3 | 287,0/273,8 |
| 20 ordinarie helrendering | 94,0/96,5 | 93,8/96,4 | 93,7/94,4 | 96,5/94,9 |

I första försöket, innan stöd för filtrerad täckning under ytterligare lager, var B:s p95 för utspridda märken 11,2 ms, opak täckning 1,3 ms och täta halvtransparenta lager 258,5 ms. Tiderna varierar. I slutprovet ökade medianen i den halvtransparenta kontrollen med 1,6 ms medan p95 sjönk 5,3 ms. Det fallet använde full omkomposition alla 25 gånger. **D05 är fortsatt öppet** eftersom halvtransparenta lager och ordinarie helrendering överskrider 16,7 ms. Fysisk mobil har inte mätts här.

#### Enfärgade, halvtransparenta lager och ordinarie helrendering

Ett mellanlager med exakt opakt underlag och enfärgat mål samt enfärgade överlager kan beräknas för alla 256 möjliga underlagsvärden per färgkanal. `solidMap` tar 768 byte per sådan bild. Varje tabellvärde beräknas nerifrån och upp med samma operationer och filterordning som `recompose`. Först den sista tilldelningen till `Uint8ClampedArray` avrundar. Tabellen återanvänds aldrig mellan bilder. Vid ordinarie helrendering kan motorn kopiera det översta underlagret om det är en ofiltrerad opak helfyllning med lageropacitet 1.

Endast en fyllning som ersatt alla pixlar kan bevisa enhetlig färg. Lagerbyte, filter eller ändrad opacitet kräver inga gamla tabellvärden. Penndrag, delfyllning, sammanslagning och rensning tar bort fyllningsbeviset. Den interna råbufferten är privat. Om någon läser `bytes` eller använder lagret som utdata med delad buffert krävs därefter kontroll av alla RGBA-ord innan motorn får anta enhetlig färg. Det gäller även efter ny fyllning och vid kopiering från en exponerad källa. En sparad referens kan ändra bufferten i efterhand. Inga extra fullbildsbuffertar behövs.

##### Tidsfördelning

Sätt `D05_PROFILE=solid` före `pnpm --filter @jackbox/drawing-engine run test:browser`. Edge 159.0.4402.55 körde 1920×1080 med 20 lager. Först kördes oförändrad motorkod från `2a85648` med det lokalt tillagda provet. Därefter kördes samma scener med ändrad kod och räknare för den nya tabellvägen. Mellanlagret har alfa 128, tio underlager med ett märke var och nio helfyllda överlager med alfa 128. Det redigerade fallet har ett extra penndrag i första överlagret. Ordinarie helrendering har 19 opaka helfyllningar och ett topplager med alfa 128 och lageropacitet 0,5. I den redigerade kontrollen har alla 19 underlager fått var sitt penndrag.

Median per del i ms efter fem uppvärmningar och 20 mätningar. Genomgång omfattar underlagsbygge och eventuell RGBA-kontroll. Förhandsvisningen återanvänder underlaget efter första bilden. Tabelltid inkluderar filtertabell och eventuell blandningstabell. Publicering omfattar synkron tid genom `putImageData`. Noll kan bero på mätupplösningen. Separata medianer kan inte summeras.

| Fall | Version | Genomgång | Tabell | Blandning | Publicering | Första totalt | Varm p50/p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mellanlager | Före | 0,0 | 0,0 | 331,7 | 0,6 | 375,9 | 332,5/428,0 |
| Mellanlager | Efter | 0,0 | 0,1 | 8,2 | 0,7 | 9,3 | 9,0/9,3 |
| Redigerat mellanlagerprov | Före | 0,0 | 0,0 | 259,7 | 0,6 | 307,5 | 260,3/262,3 |
| Redigerat mellanlagerprov | Efter | 0,0 | 0,0 | 272,2 | 0,6 | 280,0 | 272,9/274,9 |
| Helrendering | Före | 91,3 | 0,0 | 9,8 | 0,8 | 103,0 | 101,9/104,2 |
| Helrendering | Efter | 0,5 | 0,0 | 9,9 | 0,7 | 14,7 | 11,2/11,2 |
| Redigerad helrendering | Före | 91,2 | 0,0 | 9,9 | 0,8 | 102,2 | 101,9/103,6 |
| Redigerad helrendering | Efter | 91,2 | 0,0 | 9,9 | 0,8 | 96,2 | 101,9/105,3 |

I ett mellanprov som verifierade varje RGBA-ord även på helt interna buffertar tog förhandsvisningen 23,1/46,4 ms p50/p95. Själva kontrollen tog 13,3/36,8 ms. De separata körningarna ovan varierade även i reservfallen och räcker inte för att avgöra små prestandaskillnader.

##### Parvis kontroll

Med `D05_PROFILE=middle` på slutversionen körs första A före första B, därefter ytterligare fyra uppvärmningspar och 20 uppmätta par med växlande ordning. A använder full omkomposition för mellanlager. I kontrollen av ordinarie helrendering använder A nu `cacheOpaqueBase(lower, false)` för att tvinga genomgång av alla 19 underlagren medan B använder den ordinarie anropsvägen. Detta ersätter det tidigare provets två identiska beräkningsvägar för den raden. Kontrollavläsning av tre bildrader ingår inte i tiderna.

| Fall | Första A/B | Varm A p50/p95 | Varm B p50/p95 | Max A/B |
| --- | ---: | ---: | ---: | ---: |
| 20 täta halvtransparenta | 260,6/14,4 | 261,2/263,8 | 9,0/9,2 | 264,4/10,8 |
| Samma efter ett penndrag | 260,3/263,0 | 261,2/263,4 | 261,1/263,4 | 267,3/291,3 |
| 20 ordinarie helrendering | 102,1/11,3 | 101,9/104,0 | 11,1/11,2 | 104,7/11,3 |

Räknare bekräftade 25 tabellkörningar för de enfärgade lagren och 25 fulla omkompositioner för det redigerade fallet. Varm p95 för det redigerade fallet var lika i den parvisa mätningen medan maxtiden steg 24,0 ms. **D05 är fortsatt öppet.** Resultaten gäller de valda fyllningarna i Edge på dator. Ett enda penndrag kan återföra täta lager till reservvägen och fysisk mobil är inte verifierad.

##### Växla mellan topplager och mellanlager genom dokumentmotorn

`Raster.prepareUniformBlend` kontrollerar själv enhetlig alfa. För en privat helfyllning räcker fyllningsbeviset. När beviset saknas eller bufferten har exponerats kontrolleras alfavärdena innan en tabell kan användas. Blandad alfa går till den aritmetiska reservvägen. `cache.forAlpha` får endast två tal, alfavärdet och lageropaciteten. Verklig exponering via `bytes` eller delad renderingsbuffert kräver fortfarande kontroll av samtliga RGBA-ord, även efter ny fyllning.

Sätt `D05_PROFILE=product` före `pnpm --filter @jackbox/drawing-engine run test:browser`. Edge 159.0.4402.55 körde två dokument på 1920×1080 med 20 lager genom `createPenDocument`. A skapade tio pennmärken och tio helfyllningar och tvingade den tidigare läsningen via `bytes`. B spelade upp de 20 operationerna och använde intern läsning. Båda visade en fyllning i taget som översta synliga lager, förhandsvisade invertering, renderade till Canvas och avbröt. Därefter visades alla lager och intensiteten varierades för det elfte lagret. Mätningen omfattar `previewFilter` och `render` men utesluter dokumentbygge, återspelning, de tio inledande toppförhandsvisningarna och kontrollavläsning. A kördes före B. Första bilden ingår i fem uppvärmningar före 50 mätningar. Alla tider i ms.

| Läsning | Fulla RGBA-kontroller under 55 bilder | Första | Varm p50/p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| Via `bytes` | 550 | 27,8 | 20,8/29,3 | 31,3 |
| Intern | 0 | 8,6 | 9,0/11,2 | 11,3 |

Räknare verifierade tio förberedelser för topplager i båda fallen. Hela mittraden i Canvas var identisk vid sista intensiteten. Tabellen ovan avser den första versionen med intern läsning (`a64b8d3`). Vid en upprepning där enbart tal skickades till cachen gav A p50/p95 21,9/28,6 ms och B 8,9/9,5 ms. B:s första bild tog 8,6 ms och högsta varma tiden blev 11,0 ms. Antalet fulla kontroller var återigen 550 respektive 0. Provet gäller en körning på dator och isolerar ett flöde med enfärgade fyllningar. **D05 är fortsatt öppet** för långsammare reservfall och mobil verifiering.

#### Förhandsvisning efter lokala drag på täta fyllningar

För varje privat raster med helfyllning sparas efter första draget en rektangel med fyra heltalsgränser. Den omfattar alla drag sedan fyllningen, även när motorn redan har renderat de ändrade pixlarna. Det tidigare beviset om helfyllning tas bort direkt. Rektangeln visar endast var färgen kan avvika. Kopiering tar med en egen kopia av gränserna. Rensning, ändrande delfyllning och sammanslagning tar bort dem.

När målet och samtliga överlager är privata och bara har sådana ändringar eller är helfyllda kan motorn använda en gemensam rektangel. Om den täcker högst en åttondel av bilden hämtas varje lagers aktuella färg från ett hörn utanför den. Motorn beräknar en ny tabell på 768 byte för bilden och räknar sedan om hela rektangeln från det råa opaka underlaget med alla lager i ursprunglig ordning. Inget avrundat mellanresultat läses tillbaka. Gränsen är en försiktig avvägning för att undvika dubbelt arbete över stora ytor. Större ändringar, okänd historik och exponerade råbuffertar använder de tidigare beräkningsvägarna. Ingen fullbildsbuffert har tillkommit i motorn.

##### Dokumentprov

Sätt `D05_PROFILE=edit` före `pnpm --filter @jackbox/drawing-engine run test:browser`. Provet använder samma 20 lager och tio toppförhandsvisningar som dokumentprovet ovan. Ett fem pixlar brett penndrag går från 41 till 59 procent av bildbredden mitt på lager 12. Förhandsvisningen av invertering på lager 11 går från intensitet 0 till 1. Edge 159.0.4402.55 körde 1920×1080 med fem uppvärmningar inklusive första bilden och 20 uppmätta bilder. Tiderna omfattar `previewFilter` och `render` i ms. Motorkoden från `43865e3` kördes först med det lokalt tillagda provet. Efter ändringen verifierade även en räknare att samtliga 25 bilder gjorde en begränsad korrigering. I båda körningarna jämfördes alla 8 294 400 kanaler i sista bilden med en efterföljande bekräftad filtrering utanför tidtagningen.

| Version | Första | Varm p50/p95 | Max |
| --- | ---: | ---: | ---: |
| Före | 253,3 | 244,3/249,5 | 251,9 |
| Efter | 9,9 | 9,1/9,3 | 9,4 |

##### Parvis kontroll av liten och stor redigering

`D05_PROFILE=middle` jämför full omkomposition A med motorns vägval B i samma raster. Första A kördes före första B, därefter fyra uppvärmningspar och 20 uppmätta par med växlande ordning. De nio överlagren har alfa 128. Det lilla märket är en pixel på första överlagret och det stora är ett tre pixlar brett diagonalt drag mellan motsatta hörn. Tider i ms inklusive Canvas-publicering.

| Redigering | Första A/B | Varm A p50/p95 | Varm B p50/p95 | Max A/B |
| --- | ---: | ---: | ---: | ---: |
| En pixel | 266,9/7,3 | 267,2/269,6 | 7,1/7,3 | 270,6/7,4 |
| Diagonal | 269,4/272,2 | 267,6/269,6 | 267,6/268,9 | 270,1/270,0 |

Räknarna bekräftade 25 begränsade korrigeringar för den lilla ändringen och 25 fulla omkompositioner för diagonalen. **D05 är fortsatt öppet.** En stor rektangel kan även uppstå vid två små drag långt från varandra. Den vägen överskrider fortfarande 16,7 ms. Fysisk mobil och stabilitet mellan enheter återstår.

### D05 – radvis korrigering efter spridda drag

På privata helfyllda lager sparar ritmotorn nu ett konservativt x-intervall per berörd rad från ritloopen för penna, pensel, sudd och former. Intervallen överlever tömning av smutsiga områden och kopieras separat vid kompatibel rasterkopiering. Rensning och sammanfogning släpper beviset. Delfyllning har sedan fått eget stöd enligt nedan. Ny helfyllning återställer det på privata raster. Exponerade buffertar förblir opålitliga. Historiken bygger om intervallen via återspelning.

För ett mellanlager över ett exakt opakt underlag förenas intervallen radvis över mål och övre lager. En gemensam orörd pixel ger färgerna till kanaltabellen. Varje intervall beräknas sedan om från det råa underlaget med ordinarie flyttalsordning. Två drag på samma rad inkluderar även luckan mellan dem. Den ursprungliga gränsen var 1/8 av bildytan eller 2 048 berörda rader. Ytgränsen har därefter höjts till 1/2 enligt jämförelsen nedan. Vid bredd över 65 535 saknas intervallstöd. Två Uint16 per rad kräver vid 1 920 × 1 080 nominellt 4 320 byte per redigerat raster och 90 720 byte för 20 sådana raster inklusive en återanvänd union, exklusive objektkostnad och tillfälliga kopior.

`D05_PROFILE=rows` i Edge 159.0.4402.55 körde först `0accec5` med samma lokala mätkod och anpassat vägkrav, sedan radvarianten. En serie per fall utan omvänd ordning. `createPenDocument` med 20 lager i 1 920 × 1 080, invert på lager 11 efter 5 px penna på lager 12. Första anropet ingår i fem uppvärmningar följda av 20 mätningar. Tider i ms för preview och synkron Canvas-rendering. Sista previewbildens alla kanaler jämfördes med bilden efter commit.

| Motiv | Första före/efter | p50 före/efter | p95 före/efter | Max före/efter |
| --- | ---: | ---: | ---: | ---: |
| Hörn till hörn | 260,6/15,7 | 242,8/10,8 | 248,3/11,2 | 250,6/13,4 |
| Två korta drag nära motsatta hörn | 259,9/9,5 | 256,5/9,0 | 260,6/9,2 | 262,3/9,3 |

Tidigare gick alla 25 bilder per motiv via full omkomposition. Nu korrigerades 14 974 pixlar på 1 080 rader respektive 2 160 pixlar på tio rader per bild. Separat parvis kontroll med `D05_PROFILE=middle` på Raster-nivå gav p95 för full omkomposition respektive optimerad väg på 274,2/8,4 ms för diagonalen, 264,3/9,3 ms för en punkt och 105,0/11,4 ms för ordinarie helrendering i kontrollscenen.

### D05 – delfyllning och gränsvärden

En delfyllning på ett privat, tidigare helfyllt lager med befintliga radintervall utökar dem för varje pixel som byter färg. Det gäller även toleransfyllning. Fyllningen återanvänder återanropet för ändrade pixlar utan ny bildbuffert eller extra genomsökning. Exponerade, sammanfogade och okända underlag får inga nya intervall. En full ersättning av alla pixlar släpper gamla intervall.

`D05_PROFILE=fill` i Edge 159.0.4402.55 körde först `3ad4cdb` med lokalt mätprov, därefter ändrad motor med kontroll av vald väg. En serie per motiv och version, fem uppvärmningar och 20 mätningar. Raster-provet använder tio halvtransparenta lager över en vit opak bas. Sista bilden jämförs bytevis med full omkomposition. Previewtiden inkluderar komposition och synkron Canvas-rendering. Fyllningstiden mäts separat för 25 växlande fyllningar av de 20 första raderna ovanför ett pennstreck.

| Motiv | p50 före/efter (ms) | p95 före/efter (ms) |
| --- | ---: | ---: |
| Fyllning av 38 400 pixlar | 1,3/1,2 | 1,5/1,6 |
| Preview efter delfyllning | 236,2/15,3 | 237,9/15,4 |
| 240 pixlar bred union över 1 080 rader | 37,1/38,0 | 39,7/38,2 |
| 241 pixlar bred union över 1 080 rader | 241,1/232,1 | 244,0/236,0 |
| En pixel bred, 2 048 rader | 9,5/9,5 | 9,5/9,6 |
| En pixel bred, 2 049 rader | 242,8/229,8 | 246,2/234,7 |

Ytprovet använder två lodräta streck på 1 920 × 1 080. Radprovet använder 960 × 2 160. Båda gränserna var oförändrade i delfyllningsprovet. Nästa mätning bör skilja många korta intervall från stora ytor. Redan vid exakt 1/8 bildyta överskrids 16,7 ms. **D05 är fortsatt öppet** för stora redigeringar, mobil och stabilitet över flera körningar.

#### Direkt omfyllning utan tidigare drag

På en privat, oförändrad helfyllning är alla pixlar sammanhängande och har samma RGBA som startpunkten. Oberoende av tolerans kan nästa fyllning därför bara ändra alla pixlar eller ingen. Inga radintervall behövs. Vid samma färg avslutas fyllningen efter validering och färgjämförelse, före allokering av besöks- och körbuffertar. På en exponerad buffert kan andra pixlar fortfarande matcha toleransen och byta färg även om startpixeln är oförändrad.

Direktprovet i `D05_PROFILE=fill` körde först `be5edab` med nytt prov och sedan snabbreturen i Edge 159.0.4402.55, en serie vardera. Vid 1 920 × 1 080 växlade provet mellan två helfyllningsfärger med tolerans 0 och upprepade varje färg med tolerans 0,1 utan mellanliggande drag. Efter fem uppvärmningar gav 20 mätningar p95 på 35,5/0,1 ms för oförändrad färg och 64,8/67,1 ms för full färgändring. Efterföljande preview gav 9,5/9,3 ms utan radkorrigering eller full omkomposition. Den sista bilden var byteidentisk med referensen. Full färgändring är fortfarande dyr.

### D05 – jämförelse av radkorrigering och full omkomposition

Ytgränsen är nu halva bilden, den största jämförda ytan. Radgränsen på 2 048 och kraven på privata, betrodda underlag är oförändrade. Valet påverkar bara beräkningsvägen. Ingen ytterligare bildbuffert krävs i motorn.

`D05_PROFILE=area` i Edge 159.0.4402.55 jämför samma raster på 1 920 × 1 080 med två eller tio halvtransparenta lager över en förberedd vit bas. En linje och delfyllning på andra lagret täcker angiven yta. Första lagrets invertering varierar från noll till full. Varje mätpar använder samma intensitet, med växlande ordning och fem uppvärmningspar följda av 20 mätpar. Tiden inkluderar komposition och synkron Canvas-rendering. Förberedelse av underlaget, inmatning, fyllning, ändring av filtertabellen och kontroll av bildens samtliga byte vid intensitet 0, 0,5 och 1 ligger utanför mätningen. Första paret delar Canvas, så den andra vägen får redan initierad Canvas.

Värden i ms, full omkomposition/radkorrigering. Första serien inleddes med radkorrigering. Andra och tredje serien inleddes med full omkomposition. Första paret redovisas separat för sista serien. Mätpunkten 3/16 tillkom i sista serien.

| Lager | Yta | Rader | p95 serie 1 | p95 serie 2 | Första serie 3 | p95 serie 3 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 1/8 | 1 080 | 223,1/44,2 | 247,9/40,9 | 247,0/44,9 | 231,7/37,9 |
| 10 | 3/16 | 1 080 | – | – | 220,6/51,6 | 391,7/91,2 |
| 10 | 1/4 | 1 080 | 229,8/67,1 | 239,7/69,9 | 489,0/147,6 | 502,4/145,5 |
| 10 | 1/2 | 1 080 | 243,2/133,2 | 243,1/131,2 | 405,4/160,0 | 544,8/275,3 |
| 10 | 1/2 | 540 | 232,7/124,9 | 236,9/125,0 | 266,2/185,7 | 517,1/267,9 |
| 2 | 1/2 | 1 080 | 55,8/39,1 | 58,5/41,4 | 107,4/86,8 | 125,6/83,6 |
| 2 | 1/2 | 540 | 55,9/36,6 | 58,5/37,2 | 257,2/75,6 | 167,4/99,8 |

Serie 3 varierade mer än de tidigare serierna. Vid 3/16 blev exempelvis p50 219,1/50,4 ms. Båda vägarna påverkades. Orsaken är inte fastställd.

Separat `D05_PROFILE=fill` bekräftade den valda vägen med kontroll av sista bildens alla kanaler. Första anrop/p95 i ms var 44,5/37,2 för 240 kolumner och 36,0/37,9 för 241. Vid 961 kolumner blev det 25 fulla omkompositioner och 231,5/265,5 ms. Modultestet kontrollerar även exakt en pixel över halva ytan. För en pixel breda intervall på 960 × 2 160 blev det 13,6/10,0 ms vid 2 048 rader och 304,9/535,0 ms vid 2 049. Den senare reservvägen varierade kraftigt mellan körningar.

**D05 är fortsatt öppet.** Även radkorrigeringen missar 16,7 ms i de parvisa ytproven. Större ytor och andra enheter har inte jämförts parvis.

### D05 – tidsåtgång för komposition och Canvas-publicering

`D05_PROFILE=stages` upprepar ytprovet med tio lager, 1 080 ändrade rader och 1 920 × 1 080 i Edge 159.0.4402.55. Ytorna kördes i ordningen 1/8, 1/2, 1/2, 1/8. För de två första serierna kördes full omkomposition först i första paret, sedan radkorrigering först i de två sista serierna. Varje serie växlade ordning för varje par. Fem uppvärmningspar följdes av 20 mätpar. Alla bildkanaler jämfördes vid intensitet 0, 0,5 och 1. Första tiden omfattar enbart första anropet för respektive väg med underlaget förberett.

| Yta | Första full/rad (ms) | p95 full/rad (ms) | p50 rad (ms) |
| --- | ---: | ---: | ---: |
| 1/8 | 241,2/39,4 | 239,4/36,5 | 36,3 |
| 1/2 | 242,5/130,1 | 240,7/134,2 | 127,4 |
| 1/2 | 228,9/128,3 | 237,3/125,7 | 123,1 |
| 1/8 | 233,3/38,1 | 236,3/38,5 | 38,3 |

För radvägen delas `composeMiddle` vid första anropet till `recompose`. Förarbetet omfattar bl.a. intervallunion, tabellbygge och tabelluppslag över hela bilden. Resten inkluderar alla radkorrigeringar. En enda tidsgräns per bild undviker ett klockanrop per rad. `Raster.render` inkluderar det synkrona anropet till `putImageData`. Slutlig visning på skärmen ingår inte. Separata percentiler kan inte summeras.

| Yta | composeMiddle p95 | Förarbete p95 | Korrigering p50/p95 | Raster.render p95 | putImageData p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1/8 | 35,8 | 6,4 | 29,4/29,6 | 1,0 | 1,0 |
| 1/2 | 133,5 | 8,6 | 118,3/125,2 | 1,1 | 1,1 |
| 1/2 | 125,0 | 6,0 | 116,5/118,9 | 1,1 | 1,1 |
| 1/8 | 37,8 | 8,3 | 29,3/29,5 | 0,8 | 0,8 |

Korrigeringen tar cirka fyra gånger så lång tid för fyra gånger så många pixlar vid lika många rader. I dessa prov räknar `recompose` om samtliga tio lager per korrigerad pixel även när den ändrade ytan har samma färg utom vid kanten.

### D05 – begränsade tabeller för korrigerade färger

När minst 65 536 intervallpixlar ska korrigeras och exakt ett raster har ändringsintervall skannar motorn dess privata RGBA-ord utan bildkopia. Om intervallen innehåller högst två unika värden byggs en `#channelMap` per värde. Den befintliga opaka prefixbildens faktiska kanalbyte används vid tabelluppslag; flyttalsordning och slutlig avrundning följer den vanliga kompositorn. De högst två tabellerna använder sammanlagt 1 536 byte och lever bara under anropet. Vid tredje RGBA-värdet eller flera redigerade raster används den befintliga exakta radkorrigeringen. Mindre intervall skannas inte.

`D05_PROFILE=colors` jämför exakt radkorrigering med tabellvägen på samma tio lagers raster i Edge 159.0.4402.55, med 20 växlande mätpar efter fem uppvärmningspar. Alla RGBA-kanaler jämförs efteråt med full omkomposition vid filterintensitet 0, 0,5 och 1. Tre serier för två färger och två serier med en sen tredje färg gav följande p95 i ms:

| Ändrat intervall | Radkorrigering | Tvåfärgstabeller | Notering |
| --- | ---: | ---: | --- |
| 32 × 1 080 pixlar | 13,5–17,1 | 13,7–14,8 | Under skanningsgränsen; tabellvägen används inte |
| 240 × 1 080 pixlar | 38,1–39,5 | 11,3 | Två unika RGBA-värden |
| 960 × 1 080 pixlar | 124,7–174,5 | 16,2–18,8 | Två unika RGBA-värden; resultatet passerar 16,7 ms i två av tre serier |
| 240 × 1 080 pixlar | 41,9–68,7 | 40,5–58,6 | Tredje färgen i sista raden utlöser fallback |
| 960 × 1 080 pixlar | 139,3–168,7 | 143,4–170,2 | Tredje färgen i sista raden utlöser fallback |

Vid två färger gav profilen cirka 3–9 gånger snabbare preview. Edge-körningarna varierade även i kontrollvägen. Den sena tredje färgen ger ingen stabil uppskattning av scan-kostnaden. Profilen är syntetisk desktopmätning, inte hel editor eller fysisk mobil. D05 är fortsatt öppet; full fallback och byteorakel gäller även när skanningen avvisar tabellvägen.

### D05_PROFILE=input – riktiga verktygsoperationer

Kör i PowerShell med `$env:D05_PROFILE='input'; pnpm --filter @jackbox/drawing-engine run test:browser; Remove-Item Env:D05_PROFILE`. Edge 159.0.4402.55 mäter pennkurva, mjuk pensel och sluten fyllning vid 5, 10 och 20 lager. Tre uppvärmningspar följs av tolv växlande provpar med kandidatväg respektive tvingad exakt radväg. Tabellen visar render-p95 i två separata processer, min–max över processernas p95. Alla RGBA-byte i kandidatens och reservvägens preview jämförs vid tre parade provpunkter per scen och lagerantal. Fyllningsscenen kontrollerar även att ett inre pixelvärde ändras och att en yttre pixel förblir identisk.

| Scen | 5 lager, rad/kandidat | 10 lager, rad/kandidat | 20 lager, rad/kandidat | Sökväg |
| --- | ---: | ---: | ---: | --- |
| Böjd pennkurva | 10,6–14,6/10,6–13,6 ms | 11,9–16,8/11,9–18,5 ms | 18,3–28,5/20,0–20,9 ms | Radkorrigering; kandidatvägen väljer samma radväg |
| Mjuk penselkurva | 11,6–13,8/13,7–31,4 ms | 14,0–22,5/17,0–18,8 ms | 18,4–28,7/18,2–25,7 ms | 5 025 korrigerade rader; guard hoppar över färgskanningen |
| Sluten kontur + fyllning | 12,3–22,1/10,2–18,9 ms | 14,9–23,4/10,3–25,6 ms | 20,3–30,3/10,1–15,0 ms | Kandidaten bygger 15 färgkartor och korrigerar inga rader |

Två processer med tolv sampel vardera visar fortsatt stor variation, även efter brush-guarden. Kandidaten använde radväg för penna och pensel; fyllningskartorna kvalificerade i båda processerna. Vid 20 lager ligger penna och pensel över 16,7 ms p95, medan fyllningen låg under i båda serierna. Det här är syntetiska desktopprov, inte fysisk mobil eller hela editorns bildfrekvens. Kör fler processer och verifiera på äldre mobilhårdvara innan 60-FPS-målet bedöms.

### Lokal kontrast

Kontrast och invertering använder samma kanalvisa uppslagstabell när kedjan saknar gråskala och sepia. Byteprov täcker samtliga kanalvärden och filterordning. Stabil bildfrekvens på målutrustning är fortsatt öppen.

Kontrast kräver engineVersion 0.4. Varje kanal beräknas som round(clamp(127.5 + (C - 127.5) * (1 + intensity), 0, 255)). Alfa bevaras. Förhandsvisning, historik och journal använder samma transform. Äldre dokument behåller sina tidigare filter.

### D05 · Borttagning av filter

Från engineVersion 0.5 kan `filterRemove` ta bort ett enskilt filter via dess index i dokumentets gemensamma filterlista. Övriga filter behåller sin ordning. Låsta mållager och ogiltiga index avvisas. Kompositmål stöds fortsatt inte. En godkänd borttagning avbryter förhandsvisningen och kan ångras, göras om och återspelas från journalen. Gråskala, sepia och kontrast är fortsatt tillgängliga i version 0.5.

## Lagerblandning

Dokumentversion 0.6 stöder normal, multiply, screen och overlay via layerBlend. Låsta lager skyddas. Blandningen använder rak RGB och källans och underlagets alfa. Icke normala lägen använder full komposition utan normalvägens snabbcache. Historik och journal återspelar operationerna. Äldre dokument behåller tidigare funktioner.

## Starka färger

Från engineVersion 0.7 ökar vivid mättnaden med faktorn 1 plus intensiteten. Luminansen beräknas som 0,299 R + 0,587 G + 0,114 B. Varje kanal flyttas från luminansen med faktorn, begränsas till 0–255 och avrundas. Alfa bevaras. Förhandsvisning, historik och journal använder samma transform i filterordning. Äldre dokument avvisar vivid.
## Lokal pixelate

Pixelate använder dokumentankrade block på 8 gånger 8 och alfaviktat RGB-medel. Varje pixel behåller sin alfa. Filterkedjan körs i ordning på en kopia av lagret före blandning. Förhandsvisning, sampling och PNG använder samma kedja.

Spatiala filter kräver helrasterkomposition när källan ändras. Oförändrade lager återanvänds i en begränsad cache på högst 64 MiB pixeldata. Tillfälliga kopior och kompositbuffertar ingår inte i gränsen. Prestanda på målutrustning är ännu inte verifierad.

## Lokal oskärpa

Blur använder ett radie 3 stort boxfilter med klippta bildkanter och alfaviktat RGB-medel. Intensiteten interpolerar med ursprungsfärgen och varje pixel behåller sin alfa. Glidande summor kräver arbetsminne proportionellt mot bredden utöver resultatet. Samma spatiala kedja används för förhandsvisning, export och återspelning.

## Lokal neon

Neon beräknar färgskillnader mellan motsatta grannar och blandar en cyan kantbild med originalet. Alfa bevaras och genomskinliga grannar viktas bort. Intensiteten styr blandningen. Neon körs i samma spatiala filterkedja som oskärpa och pixelate, med samma cachegräns. Förhandsvisning, historik och journal använder samma ordning.

Lokal lagersammanfogning kräver intilliggande synliga och olåsta lager med normal blandning och full lageropacitet. Lager med riktade filter avvisas. Källans råa RGBA läggs över destinationen med avrundning till byte. Mellanliggande avrundning kan påverka halvtransparenta pixlar med en byte vid fortsatt sammansättning. Historik och journal återspelar operationen.


### Filter on the complete image

Composite filters run after visible layer filters, opacity and blending. Applying or removing one is rejected while any visible layer is locked. Applying requires a visible layer. Active-layer sampling excludes composite filters. Preview is transient and PNG uses committed filters only. Full-image filtering allocates temporary rasters and may be expensive during strokes; device performance remains unverified.

## Desktopmätning

Det frivilliga browserprovet aktiveras med `D05_DESKTOP=1` och `pnpm --config.verify-deps-before-run=false --filter @jackbox/drawing-engine run test:browser`. Återställ variabeln efter körning. Provet mäter motorinput, rendering och rAF vid 1, 5 och 10 lager. Se [testloggen](../../docs/TESTING.md) för resultat och begränsningar.

## Betrodd sammanfogning vid dokumentöverlämning

Motorversion 0.15.0 stöder journaloperationen layerFlatten med id och name.
Den skapar ett nytt olåst normalt lager från den färdiga synliga kompositen med
bekräftade filter, lagerblandning och bakgrund. Bakgrunden blir transparent och
tidigare filter tas bort. Tillfälliga förhandsvisningar ingår inte. Operationen
kan återskapas från journalen och omfattas av ångra och gör om.

Vanlig applyOperation avvisar operationen. Endast en betrodd värd får anropa
applyTrustedOperation när en ny överlämningskopia skapas. Värden måste neka
klientskapade layerFlatten och skydda överlämningsgränsen mot ångra. Äldre
dokumentversioner avvisar operationen även vid betrodd återläsning.

`previewSelection` visar en tillfällig flytt eller rotation av ett lager utan att ändra dokumentet eller historiken. `cancelSelectionPreview` återställer visningen. En bekräftad flytt använder `selectionTransform` och rensar förhandsvisningen.

## Historik i minnet

Ångra och gör om använder tillfälliga kontrollpunkter var fjärde avslutad handling. De begränsas till åtta punkter och uppskattningsvis 96 MiB. Vid behov spelas återstående journalposter om. Kontrollpunkterna sparas inte i projektfilen.
