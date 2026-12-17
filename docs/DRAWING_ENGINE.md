# Ritmotor och ritstudio

## Verktygsrad och markering

Ritytan visar en verktygsrad med former, åtta snabbfärger, egen färg och text i vald färg. Penna och pensel har storleks- och opacitetsreglage till vänster. Lagerknappen öppnar lagerpanelen till höger på breda skärmar. Varje lager har ett eget opacitetsreglage. På smala skärmar placeras panelen under bilden.

Markera genom att dra en rektangel. Dra inuti den streckade konturen för att flytta urvalet, ange rotation och tillämpa ändringen. Urvalet kan också raderas eller kopieras och klistras in i ett nytt lager. Ändringar i bilden går att ångra. Urvalet avser det aktiva lagret och använder inga externa bilder.

Det lokala urklippsvalet rensas när dokumentet ändras. Det kan klistras in flera gånger innan andra ändringar görs.

Motorversion 0.16 stöder urvalsoperationer och intern inklistring. Äldre studioprojekt och överlämnade spelbilder uppgraderas när återspelning ger identiska pixlar. I annat fall behålls den äldre versionen. Lagerkopior ärver källans opacitet, blandning och lagerfilter. Servern kontrollerar behörigheten för källagret och ägarskapet för det skapade lagret.

## Serverstyrd sammanfogning vid stafettens lagergräns

Motorversion 0.15 kan återspela `layerFlatten` i en betrodd journal. Operationen bakar den synliga kompositen inklusive filter och blandning till ett normalt lager. Servern skapar operationen vid behov och avvisar den från klienter. Tidigare frysta journaler bevarar de ursprungliga lagren. Se [ADR 0041](decisions/0041-blind-relay.md).

## Syfte och modulgräns
En fristående ritmotor utan beroende till React, spel, rum eller nätverk. drawing-ui presenterar samma dokument i enkelt eller avancerat läge. drawing-sync tar emot och skickar ritoperationer via ett definierat kontrakt. Motorn är gemensam för båda spelen och ritstudion. Testa som egen utvecklingsyta innan multiplayeranslutning. Motorn ska kunna köras lokalt utan server.

### Tre prioriterade krav från start
1. Lokalt ritande med omedelbar respons, ingen nätverksväntan i pekarhändelser.
2. Lokal återställning med snapshots och journal i IndexedDB (föreslaget), inklusive lager, filter, historik och dokumentrevision. Spara var 5:e sekund samt efter betydande ändringar, avslut och inlämning. Respektera browserkvot och visa tydlig status vid fel. Återställ samma rum/spel/tecknings-ID utan att ersätta nyare revision.
3. Synkbar, versionsmärkt operationsmodell: uppdatera inkrementellt så åskådare ser aktuell sammansättning; snapshots för anslutning, byte av bild och reparation av förlorade paket. Se CONTRACTS.

## Grundverktyg (BESLUTAT, alla 16)
| Verktyg | Funktion / acceptanskriterium |
| --- | --- |
| Penna | Smala, skarpa frihandsdrag, jämn koordinatföring |
| Pensel | Mjuk/justerbar frihand, färg, storlek |
| Suddgummi | Radera aktuell yta/lager med transparent resultat; bakgrunden visas under |
| Fyllning | Översvämningsfyll ett sammanhängande område, kontrollerad tolerans, ingen frysning |
| Färgväljare | Palett, fri färg, RGB/HEX och alfavärde där lämpligt |
| Pipett | Läs färg från synlig bild eller aktivt lager, dokumentera läge |
| Rak linje | Förhandsvisning, slutpunkt, Shift för vinkelsnäpp |
| Rektangel | Fylld/ofylld, Shift för kvadrat |
| Cirkel | Ellips/cirkel, fylld/ofylld, Shift för perfekt cirkel |
| Text | Placera, redigera innan commit, valbar storlek, standardbundna typsnitt |
| Penselstorlek | Tydlig kontroll och förhandsvisning, rimligt intervall t.ex. 1–100 dokumentpixlar |
| Ångra | En sammanhängande operation åt gången, även fyllning/former/lager/filter |
| Gör om | Invers till ångra; förgrening efter ny operation förkastar redo |
| Rensa | Bekräfta, ångringsbar, följer låsta lager och regler |
| Zoom | Exakt lokal viewport, panorering; inga permanenta dokumentändringar |
| Tangentbordsgenvägar | Korta, dokumenterade, ignoreras i textfält |

FÖRSLAG, prototypat lokalt enligt [ADR 0010](decisions/0010-editor-shortcuts.md): P penna, B pensel, E sudd, G fyll, I pipett, L linje, R rektangel, O cirkel, T text, Ctrl/Cmd+Z ångra, Ctrl/Cmd+Y och Ctrl/Cmd+Shift+Z gör om. +/minus penselstorlek, Ctrl+mushjul zoom, Space+drag panorering och Esc avbryt återstår. Anpassa för macOS och undvik konflikt med webbläsaren. Textverktygets inmatning fångar inte ritgenvägar.

## Rendering, koordinater och input
FÖRSLAG: standardyta i spel 1920×1080 logiska bildpixlar, samma 16:9-proportioner för alla. Visuell storlek skalas, koordinater normaliseras eller anges explicit i dokumentpixlar oberoende av CSS/devicePixelRatio. Zoom/pan är lokal vy; spara inte i exporterad bild. Använd pointer events, capture och pointercancel; stör inte touchscroll utanför canvas. Stöd mus, pekskärm, ritplatta. Förhindra att pekgest avslutar en inkorrekt operation. Tryckdata används där enhet tillåter. Bundna/exporterbara teckensnitt så text blir konsekvent på åskådare.
FÖRSLAG: Canvas 2D som grund för rasterbaserad rendering och lager, WebGL/worker för kostsamma filter/fyllning efter mätning; jämför alternativ. Pensel ska målas lokalt omedelbart, sampla/batcha nätverk oberoende. Rendera endast förändrade regioner där möjligt. Optimera minne, undvik 20 × 100 fullständiga 1920×1080 RGBA-snapshots. En sådan lagerbild är ~8 MB redan okomprimerad. Använd operationell historik, deltas, checkpoints, tile-strategi, minnesgränser och tydlig kvotpolicy efter prototyp. Testa på mobila enheter.
Historikmål: minst 100 operationer under rimlig belastning; varna innan dokumentminne tar slut. Ångra/gör om är synkbara semantiska operationer, inte lokala dolda stateförändringar. Rensa, import av internt urklipp, filter, transformering och lagerordning ska också vara ångringsbara.
Samma canvas ska kunna återställas från snapshot + händelser. Om operationernas röda/visuella resultat varierar (fyllning, filter, text), skicka deterministiska parametrar/versions-ID eller komprimerade rasterpatchar. Definiera verifiering (revision/hash) i fas 0; åskådare ska inte se annan slutbild än originalet.

## Enkelt läge
Direkt start med vit bakgrund och ett ritlager, tydliga ikoner och snabb färgpalett, penselstorlek, ångra/gör om, rensa, zoom. Samtliga grundverktyg åtkomliga. Stora touchmål. Ingen lagerpanel eller komplexa filterinställningar. När ett avancerat dokument öppnas i enkelt läge ska alla synliga lager och filter fortfarande renderas; definiera säkert aktivt redigerbart lager (skapa vid behov, visa tydligt). Växling förlorar aldrig lager, filter, pixlar, timer eller historik.

## Avancerat läge (BESLUTAT: lager + förutbestämda filter)
Föreslagen omfattning:
* Lager: skapa, radera, duplicera, namn, drag/ordning, synlighet, opacitet, lås, sammanfoga, Normal/Multiply/Screen/Overlay, flytta/rotera/skala. Transparenta lager; bakgrund skyddad enligt regler. Högst 10 lager per dokument enligt Roberts beslut. Stafetten kan ha egna lagergrupper per bidrag; tidigare lager låsta om regeln säger det. Lås kontrolleras av dokumentbehörighet, inte bara UI.
* Filterpresets: Original/ingen effekt, Svartvitt, Sepia, Invertera, Oskärpa, Starka färger, Hög kontrast, Neon, Pixelkonst. Förhandsgranskning, välj hela bilden eller aktivt lager när tillåtet. Föreslagna justeringar: ljusstyrka, kontrast, mättnad, färgton, skärpa, brus, vinjettering. Spara filterparametrar icke-destruktivt där rimligt; applicerade destruktiva ändringar måste kunna ångras. Åskådare ser committat filterresultat, inte privata menyer/förhandsvisning.
* Extra funktioner att etappindela: markeringsverktyg, klipp/kopiera/klistra in egna bilddelar, gradient, spegelvändning, symmetrisk ritning, airbrush, texturerade penslar, hårdhet, penntryck. Föreslagna funktioner ska utvärderas i arkitektur och prioriteras efter kärnverktyg. Aldrig extern bildimport i spellägen.
* Anpassningsbar panel-layout: färg, lager, historik, verktyg, visa/dölj/flytta/storlek, helskärm, återställ layout; preferens sparas.

## Dokumentformat och export
Versionerat eget projektformat som bevarar alla rasterlager, lås och filter, ordning, namn, storlek och dokumentversion. Ritmotor kan exportera till PNG (slutbild) med riktig sammansättning inklusive synliga lager; osynliga lager ingår ej i PNG. Sparad final har fast revision; inget redigerande efter tidsgränsen. Studio exporterar PNG och redigerbart projekt, kan öppna egna säkra projekt efter schema-, storleks- och resursvalidering. Studio får ha fri storlek och en framtida separat importfunktion; aldrig läck in i tävlingsspel. Inga godtyckliga externa SVG/script/HTML. Lås spelversionen av dokumentet till en kompatibel motorversion.

**Lokal status · 2026-12-15:** `exportPNG()` och det lokala ritprovets nedladdningsknapp täcker PNG-slutbilden. Exporten använder sparade filter och synliga lager och lämnar tillfälliga verktygs-/filterförhandsvisningar utanför filen; revision och historik ändras inte. Edge 159 verifierar PNG-byte och webbnedladdning. Detta täcker inte versionerat redigerbart projektformat, projektlista, import/öppning eller en fristående studio.
## Studio (FÖRSLAG, planerad)
Från startsidan: "Ritstudio", rita utan timer/rum/röstning. Samma drawing-ui och motor. Lokal automatisk sparning och listade projekt, nytt projekt, öppna eget redigerbart format och exportera. Gäster lokal lagring, konton kan senare synka projekt med samtycke. Fortsätt på egen teckning efter avslutat spel via en separat kopia; finalresultatet ändras inte.

## Livesynk och åskådare
* Behörig åskådare väljer Jocke eller Maria i deltagarlista (namn, ritar/klar, anslutning); stor bild, motiv, tid kvar, helskärm. Byt och hämta aktuell snapshot/revision plus efterföljande operationer, avprenumerera på gamla. Endast nettoförändringar, inte skärminspelning eller video.
* Lokala verktyg ska inte invänta nätet. Rita progressiva penselsegment i batchar med begränsad frekvens; tillämpa exakt slutoperation; saknade segment får repareras från snapshot. Synka sudd, fill, former, text, lagerordning, lås, synlighet, opacitet, rotation, transform, blendläge, filter, undo/redo och rensa. Skicka inte zoom, privata paneler, markörposition utanför bild, e-post, auth-token eller previews av ocommittat filter.
* Endast aktuellt rum, tillåten drawing-id och fas. En aktiv spelare får inte prenumerera på andras livebild. I gemensam stafett får de se gemensam rityta under sin väntan men bara nuvarande ritare får skriva; parallell stafett får spelare bara sin tilldelade kedja. Åskådarbyte får inte kringgå den begränsningen. Om aktiva går över till åskådare kan de inte återgå till ritning samma runda/steg.
* Åskådare blockerar aldrig något, röstning/reaktioner frivilliga, host kan stänga av live och röstning. Informera att anonym bedömning inte är helt blind om en åskådare redan sett livebilden.
* Målsättningar: 60 FPS på representativ dator, <500 ms åskådarlatens på bra nät som utvecklingsmål, återställbar offlinejournal; mät p50/p95, inte garantier. Vid tappat nät: indikera förlorad livekontakt, sista synliga revision, reconnect utan dubbelritande. Offlineutkast är inte automatiskt giltig serverinlämning efter deadline.
