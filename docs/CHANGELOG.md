# Ändringshistorik

## 2026-12-15 | Motivbank och språkprov

Ett första granskningspass rättade svenska och engelska formuleringar i motivbanken och gav tre gränsfall lugnare sammanhang. Strukturaudit, närdubblettsförslag, serverprov för barnläge och interpolationsprov har lagts till. Mänsklig granskning av ålderslämplighet och språk återstår.

## 2026-12-15 | Lokala nätverks- och säkerhetsprov

Livevisning har provats med simulerade HTTP-fel och fördröjning mot lokal PostgreSQL. Ett frivilligt Edge-prov mäter processminne. Arbetsytan skannar byggda klientfiler efter kända hemlighetsmönster. En plan för kontoexport och radering dokumenterar öppna beslut.

## 2026-12-15 | Spelljud och tillgänglighetsprov

Webbklienten har frivilliga spelljud med lokal volym. Språkpar provas automatiskt och Edge-prov täcker tangentbordsfokus, anslutningsstatus och återhämtning. Livevisningen återhämtar sig efter tillfälliga serverfel. Lokala belastnings-, prestanda- och minnesprov har dokumenterats.

## 2026-12-15 | Uttrycklig gästuppgradering

Kontosidan kan efter förhandsvisning och bekräftelse överföra avslutad spelhistorik och egna teckningar från den lokala gästen. Servern verifierar båda identiteterna, bevarar spelaridentifierare och spärrar gästreferensen.

## 2026-12-15 | Konton i lokala spelrum

Verifierade konton kan skapa och gå med i spelrum. Gäster har kvar samma spelfunktioner. Kontosidan har tydligare formgivning och länkar till spelrummen. Lokala konto- och spelreferenser återkallas tillsammans vid utloggning. Två konton och en gäst har provats genom slutresultat i ett isolerat serverprov.

## 2026-12-15 | Riktig lokal Supabase

En isolerad Supabase-konfiguration och startare gör det möjligt att prova konton med Auth, PostgREST och Mailpit. Lokala HTTP- och Edge-prov passerade. Inga molnprojekt anslöts.

## 2026-12-15 | Lokala konton och privata profiler

Kontosidan erbjuder återautentiserat lösenordsbyte och e-postbyte med PKCE-bekräftelse. Lösenordsbyte spärrar serverns övriga kontosessioner.

En valbar lokal kontointegration har sessionsvalv, Supabase-adapter, privata PostgreSQL-profiler och en webbvy för inloggning och e-postflöden. Ursprungskontroll, separata flödeskakor och återkallning provas lokalt. Riktig Auth och e-postleverans återstår att verifiera.

## 2026-12-15 | Lokal spelserver och webbläge

PostgreSQL lagrar rum, spelstatus och ritjournaler. Webbklienten kan spela mot den lokala servern med gästidentitet, återanslutning och behörighetsstyrd livevisning. Spelen visar resultat och galleri. En Windows-startare hanterar ett separat lokalt databaskluster.

Spelvyn använder ritstudions redigerare med serverkontrollerade lager. Galleriurval sorteras och filtreras före sidindelning och hela sessionens bilder kan exporteras som ZIP.

## 2026-12-15 | Lokala studioprojekt och spelfundament

Studion sparar redigerbara projekt i IndexedDB och kan importera fristående kopior. Ritmotorns journaladapter används av den lokala synkmottagaren. Faslogik, bildpriser och spelens lokala valideringshjälpare har separata modulprov. Serverdrift och riktiga konton återstår.

## 2026-12-15 | Fas 2 · Privat profilpanel

En lokal profilpanel binder privata inställningar till en injicerad profilport.

## 2026-12-15 | Fas 2 · Lokalt redigeringsläge

Gästens val av redigeringsläge sparas lokalt i webbläsaren.

## 2026-12-15 | Fas 2 · Kontoflöde

En lokal kontopanel använder AuthGateway för konto och gäst. Ingen tjänst är ansluten.

## 2026-12-15 | Fas 2 · Färgreglage och filtersession

RGB-reglage delar färg med HEX och palett. Filterförhandsvisning använder en gemensam sessionskontroll.

## 2026-12-15 | Fas 2 · Återanvändbar panellayout

Panelernas placering och synlighet använder en gemensam hjälpare. Ett blandat historikprov täcker 100 operationer.

## 2026-12-15 | Fas 2 · Paneler och journalvarning

Verktyg, färger och historik kan ordnas och döljas i avancerat läge. Ritprovet varnar när den lokala journalen närmar sig sin lagringsgräns.

## 2026-12-15 | Fas 2 · Återställning av frihandsstreck

Lokala streck- och formutkast sparas under längre drag och kan återställas efter en stängd flik. Ägar- och prefixkontroll skyddar journalen.

## 2026-12-15 | Fas 2 · Textvalidering

Textdialogen visar ett lokalt fel när typsnittet saknar ett tecken. Äldre journaler kan fortfarande återläsas.

## 2026-12-15 | Fas 2 · Extern bildinmatning

Webbeditorn blockerar externa filer och bilder vid klistring och släpp. Textinmatning och intern lagerdragning fungerar fortsatt.

## 2026-12-15 | Fas 2 · Säkert enkelt läge

Enkel editor visar hur spelaren väljer eller skapar ett synligt olåst lager när aktivt lager inte går att använda.

## 2026-12-15 | Fas 2 · Lagerförflyttning

Lager kan förflyttas med numeriska reglage efter rotation och skalning. Lagerordningen kan även ändras genom att dra i handtaget. Tangentbordsstyrda flyttknappar finns kvar.

## 2026-12-15 | Fas 2 · Helbildsfilter

Filter kan tillämpas på hela den synliga bilden efter lagerfilter och blandning. Val, förhandsvisning och historik stöds lokalt.

## 2026-12-15 | Fas 2 · Lagersammanfogning

Två intilliggande kompatibla lager kan sammanfogas lokalt med bekräftelse och historik.

## 2026-12-15 | Fas 2 · Textutkast och lagertransform

Text kan redigeras efter placering och före bekräftelse. Motorn stöder lokal rotation och skalning av lager i engine 0.11.

## 2026-12-15 | Fas 2 · Pipettens källa

Pipetten kan hämta färg från synlig bild eller aktivt lager. Färgprovet ändrar inte historiken.

## 2026-12-15 | Fas 2 · Neon

Neon markerar lokala kanter med justerbar styrka. Förhandsvisning, historik och PNG använder samma filterordning.

## 2026-12-15 | Fas 2 · Oskärpa

Oskärpa använder ett 7×7 boxfilter med justerbar styrka i lokala ritlager.

## 2026-12-15 | Fas 2 · Pixelkonst

Pixelkonst använder alfaviktade 8×8 block med justerbar styrka. Förhandsvisning och historik använder samma filterordning som export.

## 2026-12-15 | Fas 2 · Starka färger

Det lokala filtret Starka färger ökar mättnaden med justerbar styrka. PNG-exporten återger också lagerblandning.

## 2026-12-15 | Fas 2 · Panelordning och bredd

Lager och filter kan flyttas i ordning och få tre lokala bredder. Återställning omfattar även synlighet.

## 2026-12-15 | Fas 2 · Lagerblandning och paneler

Lokala lager har fyra blandningslägen. Lager- och filterpanelerna kan döljas och återställas med separata webbläsarpreferenser.

## 2026-12-15 | Fas 2 · Borttagning av filter

Enskilda tillämpade filter kan tas bort från aktiva lager. Handlingen kan ångras och återspelas lokalt.

## 2026-12-15 | Fas 2 · Skydd för osparad ritning

Ritprovet varnar vid navigering under pågående eller misslyckad sparning. Två samtidiga divergerande journaler provas mot lokal IndexedDB.

## 2026-12-15 | Fas 2 · Kontrast, journal och lobby

Kontrast finns som lokalt versionsmärkt filter. Journalen bevarar poster med skadad hash och upptäcker samtidiga ändringar. Frånkopplade aktörer kan inte styra mocklobbyn eller bekräfta start.

## 2026-12-15 | Fas 2 · Lokal sepia

Sepia kan förhandsvisas och tillämpas på olåsta lager i dokument med engine 0.3. Äldre dokument behåller tidigare filterstöd. Synk är fortsatt öppen.

## 2026-12-15 | Fas 2 · Penselmarkör

Ritytan visar en storleksanpassad markör för mus och penna. Markören följer zoom och döljs när ett verktyg utan storlekskontroll väljs.

## 2026-12-15 | Fas 2 · Pekstyrning och fokus

Webbeditorn stöder tvåfingers zoom och panorering. Pågående ritdrag avbryts vid geststart. Lagerpanelen behåller tangentbordsfokus efter flytt till listans kant. Peklayout har större kontroller och anpassad lagerlista.

## 2026-12-15 | Fas 2 · Tio lager

Dokument, motor och editor begränsas till tio lager. Lager kan dupliceras och tas bort med historik. Äldre dokument över gränsen avvisas utan automatisk omskrivning. Nya lokala prestandaprov använder högst tio lager.

## 2026-12-15 | Fas 2 · Panorering med mellanslag

En fokuserad rityta kan panoreras med mellanslag och drag. Verktyget och dokumenthistoriken bevaras.

## 2026-12-15 | Fas 2 · Hjulzoom

Ctrl och mushjul zoomar kring pekaren över ritytan. Vanlig scroll lämnas åt webbläsaren.

## 2026-12-15 | Fas 2 · Helskärm

Webbeditorn erbjuder helskärm med status för stöd och fel. Historiken behålls när läget växlas.

## 2026-12-15 | Fas 2 · Tangentbord och förhandsvisning

Escape avbryter ett aktivt drag. Den skrivskyddade förhandsvisningen återför fokus till öppningsknappen vid stängning.

## 2026-12-15 | Fas 2 · Storleksgenvägar

Webbeditorn kan ändra verktygsstorlek med plus och minus. Den valfria genvägsbindningen lämnar textfält samt Ctrl-, Cmd- och Alt-kombinationer orörda.

Studion kan skapa en ny ritning med validerade pixelmått. Ritytans proportioner och PNG-export följer de valda måtten.

Studion begär bekräftelse när användaren lämnar en ändrad minnesritning.

## 2026-12-15 | Fas 2 · Ny lokal studioritning

Studion kan skapa en ny tom ritning efter bekräftelse. Avbryt bevarar bilden och historiken. Aktuellt språk följer med till den nya ritningen.

## 2026-12-15 | Fas 2 · Lokal studiorutt

Webbprovet har en separat studiorutt med gemensam editor, språkbyte och PNG-export. Studion lagrar ingen bild när sidan stängs. Studions publika typdeklaration använder nu dokumentkontraktets typ.

## 2026-12-15 | Fas 2 · Lokala editorvärdar

* Ritstudion skapar validerade dokument i minnet och binder den gemensamma editorsessionen. Rita & rösta kan stänga en lokal ritomgång och exportera PNG. Ett Edge-prov använder båda värdarna med samma motor. Servern behöver fortfarande validera en inlämning.

## 2026-12-15 | Fas 2 · Sammansatt editorsession

* Webbeditorn använder `@jackbox/drawing-ui/session` för dokumenthändelser, rityta, historikstatus, verktygsreglage och pekarhandlingar. Värden tillhandahåller motor och lokal lagring.

## 2026-12-15 | Fas 2 · Dokumenthändelser

* Webbeditorn använder `@jackbox/drawing-ui/document` för historikstatus och avregistrering av motorhändelser. Lokal journallagring ligger kvar hos värden.

## 2026-12-15 | Fas 2 · Gemensam rityta

* Webbeditorn använder `@jackbox/drawing-ui/surface` för canvasvy, historik, läge och viewport. Värden behåller dokumentet och tillhandahåller canvasadaptern.

## 2026-12-15 | Fas 2 · Sammansatta editorreglage

* Webbeditorn använder `@jackbox/drawing-ui/controls` för verktygsval, färg och inställningar. Bindningen bevarar föregående verktyg vid pipettval.

## 2026-12-15 | Fas 2 · Återanvändbar filterpanel

* Webbeditorn använder `@jackbox/drawing-ui/filter-panel` för filterkontroller. Filteroperationer och revisionskontroll ligger kvar hos värden.

## 2026-12-15 | Fas 2 · Återanvändbar lagerpanel

* Webbeditorns lagerpanel renderas av `@jackbox/drawing-ui/layer-panel`. Värden behåller validering och dokumentändringar. Modulprovet kontrollerar tillåtna lagerflyttar.

## 2026-12-15 | Fas 2 · Text och pipett

* Webbeditorn använder `@jackbox/drawing-ui/tool-actions` för pekarhantering av text och pipett. Anroparen behåller validering och verktygsbyte.

## 2026-12-15 | Fas 2 · Verktygsinställningar

* Webbeditorn använder återanvändbara bindningar för bredd, fyllning, tolerans och textstorlek. Inställningarna kontrolleras i modul- och webbläsarprov.

## 2026-12-15 | Fas 2 · Återanvändbara färgkontroller

* Webbeditorn använder `@jackbox/drawing-ui/color` för snabbpalett, HEX, fri färg och opacitet. Pipetten återför färgen genom samma bindning. Modulprov och Edge kontrollerar färg, alfa och ogiltig HEX.

## 2026-12-15 | Fas 2 · Skrivskyddad bildvisning

* Lokal förhandsvisning använder `@jackbox/drawing-ui/readonly` och samma ritmotor. Visningen samlar rendering per bildruta och stöder källbyte. Edge-provet kontrollerar bildpixlar och att inmatning inte ändrar historiken. Åskådarbehörighet och nätverk är fortsatt öppna.

## 2026-12-15 | Fas 2 · Verktygsval och viewport

* Webbeditorn använder återanvändbara bindningar för verktyg, zoom och panorering. De anropar befintliga verktygs- och canvasfunktioner. Modulprov och Edge kontrollerar val, återställning, zoom och koordinater.

## 2026-12-15 | Fas 2 · Återanvändbara historikkontroller

* Webbeditorn använder `@jackbox/drawing-ui/history` för ångra och gör om. Bindningen uppdaterar knapparnas tillgänglighet och tar bort lyssnare vid stängning. Modulen äger ingen ritdata. Edge-provet kontrollerar laddad export, tangentbord, knappar och bevarad ritning genom lägesbyte.

## 2026-12-15 | Fas 2 · Lokal gråskala

* Delat `grayscale`-preset aktiveras för engine 0.2 på synliga, olåsta rasterlager. Filterformeln och avrundning dokumenteras i ADR 0011; preview, cancel, commit, undo/redo och journal/replay verifieras i fas 2. Schemaformatet för operationer består, nya dokument får engineVersion 0.2 och 0.1-dokument kan läsas men kan inte lägga till gråskala. Nätverk och server ska kontrollera version innan synk.

## 2026-12-15 | Fas 2 · Lokala ritgenvägar

* `@jackbox/drawing-ui/shortcuts` erbjuder återanvändbar tangenthantering för P/B/E/G/I/L/R/O/T och Ctrl/Cmd+Z/Y. Textfält, väljare, contenteditable och modal rensning ignoreras. Webbprovet kontrollerar att alla nio verktyg väljs genom den publika, allowlistade modulen och att textfält behåller tangenttryck. Den mappningen är en lokal prototyp enligt ADR 0010, inte ett slutligt produktbeslut.

## 2026-12-15 | Ritmotor · D05 penselprofil

* Körningen `D05_PROFILE=input pnpm --filter @jackbox/drawing-engine run test:browser` passerade i Edge 159. Vid penselkurva över 1920×1080 och 5/10/20 lager låg fallback-renderns p50 på 9,3/11,0/15,9 ms och p95 på 23,1/36,0/28,8 ms. Den växlande kandidatvägen gav byteidentiska bilder men valde samma exakta radreserv för penseln; p95 varierade 32,2/28,2/37,2 ms. Mätningen isolerar inte en vinst av penselns skanningsguard, så den lämnas oförändrad. Resultatet är en syntetisk desktopserie och visar inte stabila 60 FPS eller mobilprestanda.

## 2026-12-15 | Fas 2 · Lokalt editorlägesprov

* `@jackbox/drawing-ui/mode` tillhandahåller nu den ramverksfria mode-controllern; webbens lokala rityta använder den för enkelt/avancerat läge utan att ersätta canvas eller motordokument. Enkelt läge döljer lager- och filterpanelerna. Controllerprov täcker initialt läge, växling, språklabels och dispose. Edge-provet verifierar samma bild och canvas efter växling mellan operationer samt fortsätter ett aktivt pekardrag över lägesbyte; det skapar exakt en revision och klarar pixelkontroll, undo och redo. En full editor-komponent är fortsatt öppen.

## 2026-12-15 | Fas 2 · Lokal PNG-export

* Ritmotorns `exportPNG()` avbildar den synliga lagerkompositionen utan att ändra historik eller revision. Det lokala ritprovet erbjuder en svensk/engelsk nedladdningsknapp med status för lyckad export och fel. Ritmotorns Edge-prov verifierar PNG-signatur, dimensioner, lagerdöljning, filterpixlar och revisionsstabilitet. Webbens Edge-prov verifierar filnamn, MIME-typ, 1920×1080-pixlar och översatt knapp. `pnpm --filter @jackbox/drawing-engine run check:module` passerade (95/95), `pnpm --filter @jackbox/drawing-engine run test:browser` passerade och `pnpm --filter @jackbox/web run check:module` passerade (5/5); `pnpm --filter @jackbox/web run test:browser` passerade (14/14) i Edge 159. Redigerbart projektformat, lista och import/öppning återstår. Fysisk mobil är inte verifierad.

## 2026-12-15 | Ritmotor · flerfärg och sammanhängande input

* `D05_PROFILE=continuous` mäter tjugo sekventiella, committade pennkurvor med 1, 2, 4 och 8 färger vid 5/10/20 lager. Kandidat och forcerad radreserv växlar ordning, och tre bildkontroller per pass matchar byte för byte. I tre separata Edge 159-processer använde enfärgsserien kartan 20/20 gånger; flerfärgsserierna använde den först och tog sedan reservvägen efter tredje råfärgen. Ett sent tredje färgvärde gav 19 kartor följt av exakt reservväg. Vid 20 lager låg enfärgad render-p50 på 7,2–9,7/12,8–15,7 ms (karta/radreserv); två till åtta färger låg ungefär lika mellan vägarna och varierade mer mellan processer. Den sena reservvägens p50 matchade radreferensen inom 0,1 ms i dessa prov. Input-p50 låg runt 0,5–0,6 ms per kurva. `check:module` passerade (95/95) och browser-smoket gick igenom. Render-p95 är max av 16 sampel i dessa rapporter; vid 20 lager nådde maxvärden 54–80 ms. Det är syntetisk Edge-desktopdata och visar inte stabila 60 FPS. Äldre mobil saknas.

## 2026-12-15 | Ritmotor · lägre tröskel för tvåfärgskarta

* Commit `8971394` sänker på `codex/d05-pen-small-maps` kartgränsen för ett betrott, ensamt ändrat raster från 65 536 till 32 768 pixlar i korrigeringsintervallen. `D05_PROFILE=input` räknar nu intervallens samlade pixelbredd, inte antal radanrop. Pennkurvan omfattar 38 227 intervallpixlar per preview; två separata Edge 159-processer med tolv mätningar per väg gav pennans render-p95-intervall 10,9–13,0/10,4–10,5 ms vid 5 lager, 11,0–13,0/7,5–9,9 ms vid 10 och 12,6–14,6/8,2–9,7 ms vid 20 (tvingad radväg/kandidat). Kandidaten aktiverade kartan i samtliga 15 anrop per profil; bytejämförelser matchade radvägen. Brush-guarden fortsatte hoppa över färgskanningen. Fyllningsprofilens karta förblev exakt. Se [ADR 0008](decisions/0008-two-color-map-threshold.md).
* `pnpm --filter @jackbox/drawing-engine run check:module` passerade (95/95). `D05_PROFILE=input pnpm --filter @jackbox/drawing-engine run test:browser` passerade i två Edge-processer med profilerna för 5/10/20 lager och vanligt pekar-, viewport-, buffert-, mus-, touch- och resize-smoke. Resultatet gäller syntetisk desktopprofil på Edge 159; 60 FPS är inte verifierat som stabilt och mobil saknas.

## 2026-12-15 | Ritmotor · realistiska previewprofiler

* `D05_PROFILE=input` mäter pennkurva, mjuk penselkurva och sluten kontur med fyllning genom ritmotorns inputväg, och skiljer operation, preview-setup och render från varandra. Kandidatens och den exakta radreservens pixlar matchade i tre parade kontrollpunkter per scen. Två Edge-processer med tolv mätningar per väg gav render-p95-intervall på 9,7–20,8/9,4–18,8 ms för penna, 14,0–23,8/13,2–30,9 ms för pensel och 14,8–16,3/10,1–10,3 ms för fyllning (radväg/tabell tillåten). Skanningen höjde penselns p95 i en serie; fyllningsscenen använde tabeller i båda serierna. Fyllningsprovet bekräftar ändrat inre och oförändrad utsida. `pnpm --filter @jackbox/drawing-engine run check:module` passerade (93/93) och Edge-provet passerade. Mätningen är syntetisk desktopdata; fysisk mobil och stabil 60 FPS återstår.
* Commit `1b1b97b` lägger till ett privat, konservativt brush-hint som hoppar över den valfria färgskanningen efter penseldrag i ett spårat raster. Exakt radkorrigering används fortsatt och komplett fyllning återställer hintens baslinje. 94/94 modultester passerade efter integration. Två Edge-processer efter guard verifierade byteparitet och gav render-p95-intervall på 9,2–13,4/9,3–13,5 ms för penna, 13,2–13,6/13,4–13,7 ms för pensel och 14,8–20,0/10,5–11,8 ms för fyllning (tvingad radväg/kandidat). Penselns färgskanning hoppas över; fyllningsscenen använde tabeller båda gångerna. Variation återstår och fysisk mobil saknas.
* Commit `7e4e3f8` utökar `D05_PROFILE=input` till pennkurva, mjuk pensel och sluten fyllning vid 5, 10 och 20 lager. Efter merge passerade `check:module` (94/94) och Edge-browserprovet med alla nio profiler och det vanliga mus-/touch-smoket. Två processer med tolv sampel vardera bekräftade pixelparitet. Vid 20 lager låg render-p95 på 18,3–28,5/20,0–20,9 ms för penna, 18,4–28,7/18,2–25,7 ms för pensel och 20,3–30,3/10,1–15,0 ms för fyllning (tvingad rad/kandidat). Stor variation kvarstår; fysisk mobil och stabil 60 FPS är inte verifierade.

## 2026-12-14 | Fas 2 · Ritverktyg, vy och lokal lobby

* Ritmotorn kan nu använda högst två tillfälliga kanaltabeller för ett stort korrigeringsintervall när exakt ett betrott raster har redigerats och intervallet innehåller högst två RGBA-värden. Vid tredje värdet eller flera redigerade raster används den exakta radkorrigeringen. Tre växlande Edge 159-serier gav p95 11,3 ms för 1/8 yta och 16,2–18,8 ms för 1/2 yta, mot 38–40 respektive 125–175 ms för radkorrigeringen. En sen tredje färg verifierade fallback med byteorakel. `pnpm check` passerade (ritmotor 93/93) och `D05_PROFILE=colors` passerade efter merge. Resultatet är syntetisk desktopmätning; D05, 60-FPS över flera serier och fysisk mobil är inte verifierade.
* `D05_PROFILE=stages` skiljer nu tabellförarbete, korrigering, `Raster.render` och `putImageData` åt i ytprovet. Edge 159 på 1 920 × 1 080 med tio lager mätte korrigerings-p95 29,5–29,6 ms vid 1/8-yta och 118,9–125,2 ms vid 1/2. Förarbete låg på 6–8 ms och publicering på högst 1,1 ms. Alla kanalbyte matchade full omkomposition vid intensitet 0, 0,5 och 1. Modulen dokumenterar kandidat till nästa avgränsade försök; D05 är inte klart.
* Efter parvisa Edge 159-prov höjdes gränsen för exakt radkorrigering från 1/8 till 1/2 av bildytan. Full omkomposition och korrigering jämfördes på samma raster med växlande ordning och byteorakel. I verifieringen efter merge var p95 vid tio lager 223/37 ms för 1/8, 234/53 ms för 3/16, 364/115 ms för 1/4 och 265/145 ms för 1/2. En körning med två lager gav 57/37 ms vid 1/2. Resultaten varierade mellan serier och når inte 16,7 ms; större yta, över 2 048 rader och exponerade buffertar använder fortsatt full fallback. `pnpm check` och Edge-profilerna `D05_PROFILE=area` och `D05_PROFILE=fill` passerade efter merge. Fysisk mobil är inte provad.
* Efter radintervallens integration spårar betrodd delfyllning befintliga ändrade rader utan extra rasterbuffert. Samma-färg fyllning med positiv tolerans returnerar direkt endast för privat, bevisat enfärgat raster; exponerade buffertar använder fortsatt full kontroll. Efter merge passerade `pnpm check` (ritmotor 92/92), `D05_PROFILE=fill` i Edge 159 och webbens Edge-svit 13/13. I profilen kostade fyllning av 38 400 pixlar 1,4 ms p95 och efterföljande preview 10,8 ms; samma-färg no-op mättes på 0,1 ms p95. Exakt 1/8-yta kostade 36,4 ms och strax över gränsen föll tillbaka till 234,8 ms. De senare fallen visar att ytgränsen behöver mätas vidare; mobil och annan hårdvara är fortsatt oprövade.
* Ritmotorn kan läsa synlig kompositfärg med pipetten och rensa ett lager som en ångringsbar journaloperation. Webbprovet täcker avbruten och bekräftad rensning, ångra och omladdning.
* Canvas-vyn har lokal zoom och panorering som omvandlar pekarpositioner till dokumentkoordinater. Vyn skalar inte om eller ändrar dokumentets pixlar.
* Den lokala lobbyn provar värdbyte, rumslås, borttagning och återställning av startbekräftelser när aktiva deltagare ändras. Det är fortfarande en testdubbel, inte serverauktorisation.
* En separat medlemskapstestdubbel provar återanslutning med samma `PlayerId`, unik lokal nyckel skild från rumskoden, avvisning efter kick och åskådarroll vid anslutning mitt i match. Den simulerar inte nätverk eller serverautentisering.
* Efter integration av varje steg passerade `pnpm check`. Webbens Edge-svit passerade 7/7, inklusive pixelprov av text och pipett efter 200 % zoom och panorering. En tidigare simulerad skrivbordsmätning hade synkron renderings p95 på 7,9 ms och bildruteintervall p95 18,0–18,2 ms, över 60-FPS-målet. Fysisk mobil/touch och synk mellan klienter återstår.
* Ritmotorns första flerlagersteg skapar, väljer och visar/döljer rasterlager. Synlig komposit, ångra/gör om, återspelning och journalformat v1 har pixelprov. En lagerkomposition med transparent överlagring, dold bas, nytt tomt lager, synk till valt lager och 20-lagersgräns provas. Fler operationer för lager och filter är fortfarande öppna.
* Efter motorintegrationen passerade `pnpm check`, motorproven 44/44 och webbens Edge-svit 7/7; ritmotorns Edge-prov för mus, emulerad touch och storleksändring passerade. Motorn återanvänder nu `ImageData` per Canvas-kontext och undviker därmed en ny cirka 8,3 MB stor pixelbuffert vid varje 1920×1080-rendering. En repeterad mätning med 100 aktiva prov per körning (20 uppvärmning, tre körningar per lagerantal, två Edge-starter) visade blandade A/B-resultat: latensintervallen överlappar vid 1 och 5 lager och var lägre vid 20 lager i cache-versionen. En ny körning efter merge gav aktivt drag/commit/render p95 12,7/9,4/4,5 ms för 1/5/20 lager. Det separata bildruteprovet med statiska visningslager nådde p95 33,5 ms; det verifierar inte flerlagersredigering eller 60 FPS. Full editorprestanda och mobilprestanda är fortsatt öppna.
* Webbprovet har nu en lokal lagerpanel med skapa, välja, visa/dölja och en gräns på 20 lager. Lageroperationer ingår i ångra/gör om och IndexedDB-journalen; pixelprovet verifierar verktyg på valt lager samt återställning efter omladdning. Efter integration passerade `pnpm check` (ritmotor 44/44, webb 5/5, databas 8/8) och Edge-sviten 9/9. Övriga lageråtgärder, filter och studio saknas fortfarande.
* Ritmotorn hanterar nu även lås, opacitet, ordning och namnbyte som reversibla operationer i journal v1. Pixelprov täcker kompositresultat, spärrar för låsta lager, verktygets mål efter lås/döljning samt ångra/gör om/återspelning. Efter integration passerade `pnpm check` (ritmotor 49/49, webb 5/5, databas 8/8) och ritmotorns Edge-prov för mus, emulerad touch och storleksändring. Edge 159:s aktiva drag/commit/render-p95 i detta prov låg mellan 2,5–5,2 ms vid ett lager, 3,7–9,6 ms vid fem och 3,8–7,9 ms vid tjugo; bildrute-p95 låg mellan 16,8 och 19,9 ms. Det är ett simulerat desktopprov och verifierar inte fysisk mobil, hela editorn eller filterprestanda. Webbpanelen har ännu inte kontroller för de nya motoroperationerna.
* Motorn har ett lokalt invert-filter med preview, cancel, journalförd commit och undo/redo. Förhandsvisningen ger pixelkorrekt resultat på ett olåst rasterlager; kompositmål, andra presets och UI är avsiktligt utanför prototypen. Efter integration passerade `pnpm check` (ritmotor 56/56, webb 5/5, databas 8/8) samt ritmotorns Edge-pixelprov för mus, emulerad touch, resize och filter. I den begränsade 1920×1080-benchmarken med täckande, opakt topplager gav agentens körning p95 13,0–13,4 ms, men två separata samordnarkörningar varierade mellan 13,2 och 21,4 ms för preview; första preview varierade mellan 12,1 och 17,7 ms. Filter-p95 är alltså inte stabilt under 16,7 ms ens i detta gynnsamma fall. Halvtransparenta pixlar, lägre filtermål, fysisk mobil och hela editorn är fortsatt overifierade. Ingen produktpanel har byggts och D05 är inte klar.
* Ritlagrens webbpanel har nu även lås, opacitet, upp/ner-ordning och namnbyte. Text finns på svenska och engelska; lås spärrar ändringar och fokus bevaras efter validering. Historik/journal och omladdning täcks av Edge-provet. Den statiska allowlisten inkluderar filtermodulen så att ritsidan kan starta med D05-koden installerad. Efter merge passerade `pnpm check` och Edge-provet `pnpm --filter @jackbox/web test:browser` 10/10. Ett första Edge-försök i begränsad processmiljö kunde inte starta Edge; omkörningen med tillåten processstart passerade.
* Renderbufferten för invert-provet delas nu med `ImageData` när webbläsaren bevarar samma pixelarray; reservvägen kopierar säkert om den inte gör det. Edge-prov verifierade återrendering och växling mellan två Canvas-kontexter. Efter ändringen mättes 1920×1080 total render-p95 till 17,7/20,1/21,8 ms vid 1/5/20 opaka lager, och 127,3 ms för fem lager med halvtransparent topplager i samordnarens senaste körning. LUT/komposition stod för 16,6/18,6/19,8 ms respektive 126,6 ms; bufferkopiering låg på 0–0,1 ms. Resultaten visar att kompositionsarbetet dominerar och att 16,7 ms-målet inte är stabilt uppnått. Provet kördes i Edge på desktop, inte på fysisk mobil. D05 är fortsatt öppet; filterpanelen saknas.
* En andra exakt optimering återanvänder kompositbuffertens råminne som mellanlager när inverteringsmålet är överst och alla lager under det blandas binärt över en opak bakgrund. Differentialprov jämför byte för byte mot full komposition över alla alfavärden, kanalvärden och fem intensiteter; ogiltiga cachefall använder full omkomposition. Efter merge klarade `pnpm check` (ritmotor 60/60, databas 8/8), ritmotorns Edge-prov och webbens Edge-svit 10/10. I två Edge-körningar av halvtransparenta pixlar på fem lager sjönk p95 från 147,6 ms till 22,7 respektive 38,6 ms; första anropet efter cacheuppbyggnad låg på 52,7 respektive 65,9 ms. Opaka p95 i den senaste körningen var 18,5/19,0/23,5 ms för 1/5/20 lager. Mätningarna är en körning per version/prov och visar fortsatt variation; samtliga senaste p95 överstiger 16,7 ms. Fysisk mobil, tät halvtransparens med blandade underlager och filterpanelen återstår. D05 är inte klart.
* Ett ytterligare prefixprov återanvänder opaka underlager vid filterförhandsvisning på ett mellanlager och fortsätter befintlig komposition från målet uppåt. Byteprov täcker olika lagerpositioner, hål, alfa, opacitet, sparade filter, omordning, ångra/gör om och avbrott. Modulens första före/efter Edge-prov gav p95 94,1/78,2 ms, men samordnarens två upprepade prov efter ändringen gav 135,6 och 116,3 ms. Det finns därför ingen stabil visad vinst i detta fall; tiderna är dessutom långt över 16,7 ms. Alla körningar använde 1920×1080 och 20 uppvärmda mätningar. Förhandsvisningen är pixelverifierad, men mellanlagerprestanda, fysisk mobil och hela editorn är fortsatt öppna.
* Komposition över verifierat opakt underlag hoppar nu över redundant alfaberedning och division med 1. Differentialprov täcker 65 536 kombinationer av alfa/kanalvärde, åtta opaciteter, två lagerordningar och en filterkedja; transparent bakgrund behåller den generella beräkningen. Efter merge passerade `pnpm check` (ritmotor 63/63, databas 8/8) och Edge-provet för ritmotorn. Agentens enskilda p95-före/efter var 138,6/75,2 ms för mellanlagret och 34,2/17,9 ms för topplagret. Samordnarens post-merge-körning gav 68,4 och 19,2 ms. Samtliga p95 är över 16,7 ms; enskilda före/efter-körningar och fortsatt variation ger ännu ingen stabil verifiering. Fysisk mobil och produktpanel återstår. D05 är inte klart.
* Topplager med opacitet under 1 kan nu återanvända ett verifierat opakt prefix; opacitet 1 behåller sin direkta väg. Bytejämförande prov täcker opacitet 0, 0,42, 0,5 och 1 mot en separat återspelad motor, inklusive ogiltiga cacheunderlag, ångra och bekräftelse. Efter merge passerade `pnpm check` (ritmotor 64/64, databas 8/8) och Edge-provet för ritmotorn. Fem lager med målalfa 128 och lageropacitet 0,5 gav agentens p95 58,2 ms efter ändringen och samordnarens separata post-merge-prov 48,9 ms. De uppmätta körningarna ligger fortsatt över 16,7 ms; variationen mellan enskilda prov är stor och stabil vinst är inte fastställd. Fysisk mobil, halvtransparenta underlager och produktpanel återstår. D05 är inte klart.
* En 64 KiB blandningstabell återanvänds nu för ett begränsat fall: opak underlag och ett topplager med enhetlig alfa, opacitet 1. Varierande alfa använder befintlig beräkning. Efter merge passerade `pnpm check` (ritmotor 68/68, databas 8/8), ritmotorns Edge A/B-prov och webbens Edge-svit 11/11 med HTTP 200 för den exakta modulrutten och utan sidfel. I samordnarens korrigerade Edge 159 A/B-körning på fem lager och enhetlig alfa 128 gav tre uppslagsserier p95 14,0–15,3 ms mot tre direkta serier på 21,5–22,1 ms; uppslagsseriernas max var 15,7–16,2 ms. De första anropen tog 26,4–41,1 ms och tabellförberedelsen 1,2–2,9 ms. Detta verifierar budgeten bara för det avgränsade varma fallet. Halvtransparenta topplager med opacitet under 1, mellanlager och andra alpha-fördelningar missar fortsatt målet i tidigare prover. D05 är fortsatt öppet; ingen filterpanel finns.
* Blendtabellen gäller nu även ett topplager med opacitet under 1, med exakt koefficient `(alphaByte / 255) * opacity`; den kräver enhetlig alfa och verifierat opakt underlag. Mellanlager, varierande alfa och olämpligt underlag använder fortfarande ordinarie flyttalskomposition. Efter merge passerade `pnpm check` (ritmotor 69/69, databas 8/8), Edge-provet för motorn och webbens Edge-svit 11/11. I samordnarens Edge 159 A/B-prov med alfa 128/opacitet 0,5 var p95 vid 1/5/20 lager 15,8–16,8 / 14,4–15,9 / 13,8–15,4 ms med uppslag, mot 61,0–62,3 / 55,9–60,0 / 51,0–56,1 ms med direkt beräkning. En av nio uppslagsserier låg strax över 16,7 ms. Första anropet med uppslag tog 16,3–20,5 / 27,0–36,8 / 74,5–84,1 ms för 1/5/20 lager. Tabellen verifierar ett avgränsat uppvärmt fall; första anropet och andra filterfall är fortfarande långsamma. D05 är öppet och filterpanelen saknas.
* Ordinarie helrendering kan nu förbereda ett exakt opakt underlag i kompositens befintliga råbuffert, som första topplagerförhandsvisningen återanvänder. Byteprov täcker glesa lager med hål, sparat underfilter, blandad alfa, bråktalsopacitet, transparent bakgrund, delrendering och historik. Efter merge passerade `pnpm check` (ritmotor 73/73, databas 8/8) och `D05_BLEND_AB=prefix` i Edge 159. I samordnarens separata omkörning av 1920×1080 låg 20-lagers helrendering på 105,6–114,3 ms, första preview på 12,6–13,3 ms och varm preview-p95 på 13,9–14,6 ms; små aktiva drag låg på p95 1,8–1,9 ms. En tidigare före/efter-jämförelse, med baslinje `302bb4d` och ny kod `10a033d`, visade 80,1–93,7 mot 15,2–15,7 ms för första preview men körde alltid baslinjen först. Helrendering överstiger fortsatt 16,7 ms, varma p95 varierar, mellanlagrets total-p95 var 79,0 ms (komposition 77,7 ms) i detta prov och mobil är overifierad. D05 förblir öppet och filterpanelen saknas.
* Profilering visade att sökningen efter innehåll i 19 glesa underlager tog 61,8 ms median och att Canvas-publicering tog cirka 1 ms. Motorn avgränsar nu sökningen till konservativa pixelintervall och kopierar opaka, ofiltrerade RGBA-pixlar som ord. Byteprov täcker gränsernas livscykel genom rensning, eraser, fill, kopiering, komposition och delområdesuppdatering. En separat Edge-jämförelse med samma mätprov på baslinjen `fe0e79e` och ändringen `4cf0a07` gav 20 lager med 19 glesa underlager p95 114,7 → 48,3 ms, och 19 fyllda underlager p95 286,8 → 152,2 ms. Samordnarens post-merge-prov gav p95 55,3 ms för glesa och 167,5 ms för fyllda underlager; baslinjen kördes först utan växlande ordning. Ett första intervallprov gjorde täta lager långsammare och förkastades. `pnpm check` passerade (ritmotor 74/74) och `D05_PROFILE=1`-provet passerade i Edge 159. Helrendering överstiger fortfarande 16,7 ms, tomma lager varierar uppåt och mobila enheter samt filtrerade underlager är overifierade. D05 är fortsatt öppet.
* Ordinarie komposition återanvänder nu samma 64 KiB-blandningstabell för det sista lagret när en full fyllning bevisat enhetlig alfa; blandad alfa använder aritmetik utan extra alfasökning. Exakta pixelprov täcker alla alfavärden och färgkanalpar samt filter, lageropacitet, hål och reservväg. Efter merge passerade `pnpm check` (ritmotor 76/76) och `D05_PROFILE=top` i Edge 159. I 20 växlade A/B-par låg p95 direkt/optimerad på 56,3/15,8 ms för gles alfa, 60,5/15,3 för filter och 55,1/15,9 för ändrad opacitet; med tidigt/sent hål 56,5/24,0 och 59,5/22,4; med täta/tätt opaka underlager 171,0/135,5 och 172,7/141,8. Räknare bekräftade 25 uppslag i varje jämn-alfa-scen och 25 aritmetiska fallbackar i blandade scener. Första glesa B-anropet tog 20,5 ms inklusive 1,7 ms tabellbygge. En serie på dator räcker inte för stabila slutsatser; blandade och täta fall missar fortsatt 16,7 ms. Fysisk mobil är inte provad. D05 är fortsatt öppet.
* Den lokala webbritytan har nu en tvåspråkig Invert-panel med Förhandsvisa, Original och Tillämpa. Preview skapar inte historik eller sparning; Apply ger ett ångringsbart journalsteg. Låsning, döljning, lagerbyte och nya ritdrag rensar en inaktuell preview. Pipetten läser av det som syns, även en tillfällig preview. Fokus, 320 px layout och status läses in i Edge-provet. Efter merge passerade `pnpm check` samt `pnpm --filter @jackbox/web test:browser` 13/13. Panelen finns i det lokala ritprovet, inte i spel eller studio. D05 och fysisk mobilprestanda är fortsatt öppna.
* Preview på ett mellanlager räknar nu om hela lagerstacken från rått opakt underlag, men endast inom konservativa radrutor där övre lager kan ha innehåll. Bredare eller okända områden använder full omkomposition. Bytejämförande prov täcker båda vägarna. Efter merge passerade `pnpm check` (ritmotor 77/77) och `D05_PROFILE=middle` i Edge 159. I 20 växlade A/B-par för 1920×1080 var varm p95 före/efter 97,7/15,5 ms för fem glesa lager och 220,9/15,1 ms för tjugo. Första optimerade anropet tog 22,4 respektive 13,5 ms. Spridda/täta mål tog reservvägen: p95 213,9/216,9 respektive 366,9/377,1 ms före/efter. Samordnarens Edge-omkörning av webbsviten passerade 13/13. Det är en desktopserie; breda och täta mål missar budgeten, och D05 förblir öppet.
* Mellanlagerpreview hoppar nu över lager som döljs av en verifierat opak helfyllning med opacitet 1; filtrerad täckning och lager ovanför behålls. För andra mål komponeras bara unionen av separata, konservativa radrutor. Pixeloraklet jämför hela bilden mot full replay och täcker filter, överlager, opacitetsändring, penna, suddning, ångra/gör om och reservväg. Efter integration passerade `pnpm check` (ritmotor 79/79), `D05_PROFILE=middle` i Edge 159 och `pnpm --filter @jackbox/web test:browser` 13/13. I 20 växlade A/B-par på 1920×1080 var p95 före/efter 152,1/11,0 ms för spridda märken, 256,4/1,5 ms för tät opak täckning och 176,2/15,9 ms för filtrerad täckning med överlager. Tät halvtransparent kontroll använde oförändrad reservväg (263,7/265,1 ms); vanlig helrendering var 97,0/95,9 ms. De första optimerade anropen tog 11,4/6,6/16,1 ms i dessa tre snabba fall. En Edge-desktopserie visar riktad vinst men inte stabilitet mellan enheter; tät halvtransparens och helrendering ligger långt över 16,7 ms. D05 är fortsatt öppet.
* För verifierade enfärgade fyllningar ersätter en exakt 768-byte LUT lager-för-lager-komposition över opakt underlag; en ofiltrerad, helopak toppraster kan även kopieras direkt. LUT:en simulerar samma beräkningsordning som reservvägen och avrundar först vid slutlig byte-skrivning. Fulla pixelorakel täcker alfa 0–255, fyra opaciteter, filter, ordning, buffertalias och sena mutationer. Cachen får bara numerisk alfa/opacitet; felaktig runtime-opacitet avvisas. Efter integration passerade `pnpm check` (ritmotor 86/86), `D05_PROFILE=product` i Edge 159 och webbens Edge-svit 13/13. I 20-lagers A/B-provet med tät halvtransparent stack var p95 263,8→9,2 ms; helrendering av helfylld stack var 104,0→11,2 ms. I dokumentflödet med 20 lager gick preview-p95 21,2→9,1 ms och fulla RGBA-kontroller 550→0; första bilden tog 26,6→8,3 ms. Det senare var en enda Edge-serie med baslinjen först. Efter penndrag på helfylld övre layer föll motorn tillbaka till full komposition (p95 263,4 ms), vilket bevarar korrekthet men missar budgeten. Fysisk mobil är inte testad; D05 är fortsatt öppet.
* Små redigeringar av tidigare helfyllda lager behåller nu en konservativ omslutningsruta över drag; LUT:en används utanför rutan och hela lagerstacken räknas om byteexakt från rått opakt underlag inuti. Rutan krymper aldrig, och exponering av buffert, delfyllning, sammanslagning eller ändring över 1/8 av bilden väljer full fallback. Efter merge passerade `pnpm check` (ritmotor 89/89), `D05_PROFILE=edit` i Edge 159 och webbens Edge-svit 13/13. På 1920×1080 med 20 lager sjönk preview-p95 249,5→9,4 ms efter ett litet drag; browser-oraklet jämförde alla 8 294 400 kanaler med fullrenderad referens. Ett helbredds diagonalt drag faller fortsatt tillbaka (p95 268,9 ms). Det är en desktopmätning; stora ändringsrutor och fysisk mobil är fortsatt öppna och D05 är inte klart.
* Den globala ändringsrutan ersätts nu med ett konservativt, exklusivt `[left,end)`-intervall per rad och raster. Råprefixen används utanför intervallen och hela stacken komponeras om från rått underlag i varje korrigerad rad. Metadata är 4 320 byte per 1080-raders raster; tjugo raster plus en återanvändbar unionsbuffer tar 90 720 byte. Över 1/8 ändrad yta, 2 048 rader, dimensionsgräns eller exponerad buffert används full fallback. Tester täcker `Uint16`-slut vid bredd 65 535, fallback vid 65 536, radtak, överlapp, mellanrum, copy, escape, ångra/gör om/replay och helbildsoracle. Efter integration passerade `pnpm check` (ritmotor 91/91), `D05_PROFILE=rows` i Edge 159 och webbens Edge-svit 13/13. I ett 20-lagers 1920×1080-prov var varm p95 före/efter 248,3/11,0 ms för diagonal och 260,6/9,2 ms för två separata drag; första optimerade diagonalbilden tog 15,7 ms. Helbildsoraklet matchade alla pixlar. En körning på en dator visar inte stabilitet mellan enheter; stora ändringar och fysisk mobil återstår. D05 är fortsatt öppet.

## Fas 1 · Text och lokala kontoprov

* Ritprovet har enradig text med valbar färg och storlek. Det medföljande pixeltypsnittet stöder svenska och engelska tecken. Textens pixlar och historik återställs vid omladdning.
* Den lokala kontodubbeln simulerar registrering, verifiering och lösenordsåterställning. Engångsbesked löper ut och slutförd återställning drar in kontots test­sessioner.
* `pnpm check` och fem webbprov i Edge passerade. Testmigrationer och verklig autentisering återstår.

## Fas 1 · Former och fyllning

* Ritprovet har linje, rektangel, ellips och sammanhängande fyllning med tolerans. Former förhandsvisas under draget, och Shift begränsar vinklar och proportioner.
* Pixelprov täcker former, sammanhängande RGBA-fyllning, avbrutna drag och återställning av historiken. Edge-provet täcker ritning, fyllning, ångra, gör om och omladdning.
* Fyllningen körs synkront. Ett helt område på 1920×1080 kan ta mer än en bildruta att fylla. Fysisk pekinmatning och prestanda på mobil återstår.

## Fas 1 · Pensel, suddgummi och lokal ritjournal

* Ritmotorn ritar mjuk pensel och suddar i ritlagret. Historiken kan spela upp alla tre verktyg och återställa samma pixeldata.
* Journalen lagrar kompletta drag och historikändringar i IndexedDB. Den kontrollerar format, kontrollsumma och revisioner. Äldre eller avvikande historik avvisas innan en befintlig sparning skrivs över.
* Webbens lokala ritprov finns på svenska och engelska. Det använder den gemensamma ritmotorn för färg, bredd och historik.

## Fas 1 · Penna i webbläsaren

* Ritmotorns Canvas-koppling hanterar mus, pekinmatning och avbrutna drag. Vid omskalning behåller dokumentet sin upplösning. Edge-provet körs med `pnpm --filter @jackbox/drawing-engine test:browser`.
* På 1920×1080 låg p95 för det synkrona ritarbetet på upp till 3,7 ms i två skrivbordskörningar. Intervallet mellan bildrutorna låg på p95 16,7–16,8 ms. Provet använder ett redigerbart lager med upp till 19 statiska Canvas-ytor. Fysisk touch, flera redigerbara lager och beständig återställning återstår.

## 2026-12-13 | Start av fas 1
* Samordnaren har förberett gemensam körning av modulernas lokala kontroller efter kontraktsbygget. Grupp 1 arbetar i separata grenar från `fc841b4`.
* Integrerat i ordning efter granskning och med `pnpm check` efter varje gren.
  1. Ritmotor `f3d7dd3` med penna på ett lager, ångra/gör om och återspelning i minnet. Vid separat prov på 1920×1080 gav 100 drag följt av ångra och gör om 102 operationer och identiska pixelbuffertar efter återspelning i ett nytt dokument. Canvas-målet var simulerat.
  2. Multiplayer `e8852a0` med lokala regler för Ready, Start, rollbyten och ändrade inställningar.
  3. Webb `b532fd2` med svensk och engelsk gästingång till ett lokalt provrum.
  4. Autentisering `538cf13` med testdubbel för gäster, sessionstid, ihågkomst och utloggning.
* 39 tester i `pnpm check` och ett separat webbläsarprov i Edge passerade. Delarna är fortfarande fristående. Nästa prioritet är att prova pennan med riktig Canvas och pekhändelser, mäta respons och säkra journalen vid avbrott. Övriga verktyg, sammankopplad lobby, riktig autentisering och testdatabas återstår.

## 2026-12-13 | Godkänd fas 0
* Lagt till lokal verktygskedja, låsfil, CI-konfiguration, `@jackbox/types` 0.1.0 med scheman, testdubblar och tester samt Canvas-prov.
* Dokumenterat fem ADR, mätvärden, kostnadsantaganden, ansvar och öppna frågor i [granskningsunderlaget](PHASE_0.md). Robert godkände grunden och förberedelse av grupp 1 med ritmotorn först.

## 0.0.1 | 2026-12-13
* Skapat scaffold, svenska projektdokument, modulinstruktioner, agentprompter och worktreeverktyg.
* Inga färdiga körbara spel, tjänster eller beroenden inkluderade.
* Implementering, backend och ramverk inväntar fas 0.
