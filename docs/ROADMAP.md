# Roadmap och leveransgrindar

## Blind ritstafett · beslutat spelläge

Leveransen omfattar individuellt motivval, samtidiga ritomgångar i en fryst ring, skyddade bidrag, återanslutning och värdstyrd presentation med galleri. Verifieringsgrindarna är automatiska flöden för 2, 3, 4, 5 och 12 spelare samt ett lokalt webbläsarprov med fyra separata klienter. Se [spelregler](GAME_RULES.md) och [ADR 0041](decisions/0041-blind-relay.md).

## Utträde under ritning · 2026-12-16

* Ritvyn har ”Lämna lobbyn” till höger om inlämningen. Utträdet använder rummets befintliga kommando och återgår till sidan där man kan skapa eller gå med i ett annat rum.
* Arbetsytans kontroll och ett lokalt Edge-prov passerade. Edge-provet kontrollerade placering och utträde direkt från ritvyn. Nästa fysiska flerspelarprov återstår.

## Individuell återgång från galleriet · 2026-12-16

* Alla roller kan lämna galleriet själva. Värden öppnar lobbyn för nästa spel utan att flytta övriga från bildvisningen.
* Galleriet förblir tillgängligt för deltagare som är kvar i rummet. Sidval och filter sparas per deltagare. Utträde ur rummet återkallar åtkomsten.

## Automatisk AFK-hantering · 2026-12-16

* Efter två minuter utan spelarinput flyttar servern övertaliga aktiva spelare till åskådare och visar AFK. Två aktiva platser bevaras. En värd som flyttas överlåter värdskapet till en aktiv spelare.
* Webbens mus-, tangentbords- och pekhändelser rapporteras separat från närvarons automatiska livstecken. Återgång till aktiv roll görs av värden i lobbyn. Flerklientsprov på riktiga enheter återstår.

## Automatiska spelövergångar · 2026-12-16

* Bekräftat motivval öppnar ritverktyget automatiskt för tilldelade ritare. Röstning och reaktioner delar en nedräkning på 10 sekunder och går vidare tidigare när alla röstberättigade aktiva är klara.
* Omgångsresultat visas i 15 sekunder eller tills alla aktiva klickat Redo. Slutvisningar har också tidsstyrda övergångar. Åskådare blockerar inte.
* Spel-, server- och webbkod samt regler och tester är uppdaterade. Arbetsytans ordinarie kontroll och ett lokalt Edge-prov av automatisk navigering passerade. Flerklientsprov med verkliga spelare återstår.

## Fas 6 · Studio-uthållighet och fysiskt provunderlag · 2026-12-16

* Ett frivilligt lokalt Edge-prov klarade åtta cykler med ritning, ångra och stäng/öppna studio. Samma pixelresultat, journaloperationer och projektversion verifierades efter återöppning.
* Ett kontrollprov med samma cykler utan ritning planade ut i sidans heap. Ritprovets heap ökade mellan cyklerna, även i en upprepad körning. BFCache användes inte i den testade navigeringen. Sparad ångra/gör om-historik växte tillsammans med ritaktiviteten och är begränsad av befintlig journalbudget. Provet fastställer inte läckage eller läckfrihet.
* Ett separat åttacykelprov jämförde efter GC och återöppning växande sparad historik med en exakt återställd fast snapshot. Webbläsarprovet och hela `pnpm ... check` passerade. Provet hade samma faktiska ångraantal och återställda pixlar i båda lägen. Från cykel 1 till 8 ökade växande journalen 29 757 byte och 56 operationer, medan heapen ökade 42 208 byte. Den fasta journalen hölls vid 1 464 byte och 2 operationer, och dess heap varierade 32 byte. Resultatet kopplar heapökningen till växande återläst historik i detta prov, men fastställer inte läckage eller läckfrihet. Se [testloggen](TESTING.md).
* [Checklistan för fysiskt spelprov](PHYSICAL_PLAY_CHECKLIST.md) finns som förberedelse men har inte genomförts. Inga andra självständiga lokala steg i denna del av roadmapen återstår. Nästa steg kräver Roberts medverkan för fysisk inmatning, verkliga enheter/nätverk eller beslut om extern drift och datalagring. Mobilprov är uppskjutet.

## Fas 6 · Motivgranskning och språkprov · 2026-12-15

* Ett första agentpass granskade 508 svensk-engelska motiv. Tydliga språkfel rättades och tre gränsfall fick lugnare sammanhang. En separat barnvänlighetsläsning fann inga tydligt olämpliga standardmotiv. ID och kategorier är bevarade.
* En lokal strukturaudit och riktade serverprov kontrollerar kategorier, vuxenmarkeringar, språk, unika val och uttömning. Se [granskningsprotokollet](CATALOG_REVIEW.md) och [testloggen](TESTING.md).
* Ett frivilligt verktyg föreslår möjliga närdubbletter utifrån ordöverlappning. Inga förslag hittades i nuvarande bank. Språkproven kontrollerar även variabler i meddelanden.
* Mänsklig granskning av ålderslämplighet, kulturell kontext, stereotyper och idiom återstår. Vuxenmotiven bedöms separat före offentlig användning.

## Fas 6 · Lokala nätverks- och säkerhetsprov · 2026-12-15

* Ett isolerat PostgreSQL- och HTTP-prov verifierade livebilder för 2, 5 och 12 ritare med lika många åskådare. Simulerad fördröjning och HTTP 503 hanterades med återförsök. Slutrevision och återhämtade bilder stämde. Se [testloggen](TESTING.md).
* Ett treminutersprov mätte privata byte, arbetsmängd och tillgängliga Windows GPU-räknare för isolerad Edge. Räknarna gäller processer och adaptrar och kan ha felvärden. Canvasens egna allokeringar och långsiktig läckfrihet återstår att verifiera.
* Ett sexminuters cykelprov passerade ritning, ångra och åtta stäng/öppna-cykler. Kontrollprovet utan ritning planade ut i heap, medan ritprovets heap ökade mellan cyklerna. Orsaken behöver undersökas. Se [testloggen](TESTING.md). Ingen läckfrihet fastställs.
* Byggda klientfiler skannas efter kända mönster för serverhemligheter i arbetsytans kontroller. Syntetiska prov passerade och 76 filer gav inga fynd.
* [ADR 0040](decisions/0040-account-data-lifecycle.md) beskriver föreslagen kontoexport och radering med spärrar för delade bilder och gamla token. Lagringstider och hantering av gemensamma verk väntar på beslut.
* Nästa verifiering kräver fysisk inmatning och nätverk mellan enheter. Mobilprov och extern drift återstår enligt tidigare avgränsningar.
* En checklista för nästa fysiska spelprov är förberedd i [checklistan](PHYSICAL_PLAY_CHECKLIST.md). Ingen fysisk körning har gjorts och ingen brandvägg har ändrats.

## Fas 6 · Ljud och lokal tillgänglighet · 2026-12-15

* Diskreta spelljud finns för start, nedräkning, tidsslut, avslöjande och priser. Gäster kan aktivera ljud lokalt. Konton använder profilens ljudval och volymen sparas i webbläsaren. Se [ADR 0039](decisions/0039-local-game-sounds.md).
* Språkprov kontrollerar nyckelpar för sex svenska och engelska meddelandegrupper. Kontohistorikens tomläge och länkningshjälp har förtydligats.
* Riktade Edge-prov verifierade ljudsignal med simulerad Web Audio, sparad volym och tangentbordsfokus i studions dialog med reducerad rörelse. Fysisk ljuduppspelning och skärmläsare återstår att verifiera.
* Edge-provet för lobbyn kontrollerade bevarad gästidentitet vid omladdning, simulerat serveravbrott, återhämtning och Ready med tangentbord. Ett separat lokalt PostgreSQL-prov kontrollerade tolv samtidiga spelare genom anslutning, återanslutning och start.
* Vid automatiska fasbyten återställs fokus i den aktiva fliken. Skärmläsare får anslutningsstatus och spelaren kan behålla pågående formulärtext tills omladdning bekräftas. Riktat Edge-prov passerade.
* Ett frivilligt desktopprov mätte ritmotorn vid 1, 5 och 10 lager. Kontrollpixlarna passerade. rAF p95 var 16,8 ms, med utstickare upp till 133,6 ms. Stabil 60 FPS är ännu inte visad. Se [testloggen](TESTING.md).
* Studioeditorn har mätts separat vid 1, 5 och 10 lager. rAF p95 var 16,8 ms, med maximalt 37,5 ms vid 10 lager i slutprovet. Syntetisk musinmatning nådde omkring 30 Hz. Fysisk inmatning och fullständig minnesmätning återstår.
* Transportmottagaren har provats med simulerad förlust, omordning och avbrott. Snapshot återställde slutrevision och pixlar.
* Ett treminutersprov verifierade slutstreck och ångra. JS-heap efter GC ökade cirka 1,03 MiB. Canvas- och GPU-minne är ännu inte mätt.
* Livevisning och ritvy har verifierats i Edge vid simulerade HTTP-avbrott. Livebilden töms vid fel och återhämtas med senaste PNG. Nekad åtkomst stoppar hämtningen.
* Kvar för full prestandaverifiering är fysisk inmatning, process- och GPU-minne samt realistiska nätverk mellan enheter. Fysisk mobilprovning är uppskjuten och extern drift kräver Roberts beslut.

## Gästuppgradering · 2026-12-15

* Robert har godkänt uttrycklig överföring av spelhistorik och teckningar till konto. [ADR 0038](decisions/0038-explicit-guest-upgrade.md) anger lokal omfattning och säkerhetsvillkor.
* Lokal överföring är implementerad. Samma webbläsarprofil verifierar gäst och konto, visar berörda rum och sessioner och kräver uttrycklig bekräftelse. Pågående spel och konflikter med befintligt medlemskap avvisas. Avslutad historik och egna teckningar blir läsbara från kontosidan.
* Överföringen bevarar identifierare, uppdaterar lobbymedlemskap transaktionellt och spärrar gästreferensen. Arbetsytans kontroller, riktade prov och ett riktigt Edge-prov med lokal Supabase och PostgreSQL passerade, inklusive samtidiga bildhämtningar. Se [testloggen](TESTING.md).
* Ett separat PostgreSQL-prov verifierade låsning i båda ordningarna, rollback och spärrad gäståtkomst med flera anslutningar.
* Nästa steg är att välja fortsatt arbete med lokal drift eller extern testmiljö. Extern drift kräver Roberts beslut och säkerhetsgranskning. Fysisk mobilprovning är uppskjuten.

## Verifierade konton i spelrum · 2026-12-15

* Konton kan skapa och gå med i rum med verifierad serveridentitet. Gäster använder sin egen identitet med samma spelfunktioner. Webbens kontosida leder till spelrummen och har fått tydligare form och fokusmarkeringar.
* Kontoreferensen binds till en aktiv lokal session. Utloggning och lösenordsbyte spärrar spelåtkomst. Återinträde med samma konto behåller rummet. Byte av konto skapar en ny spelkontext. Se [ADR 0036](decisions/0036-local-account-game-identity.md).
* Arbetsytans lint, typkontroll, bygge och modulprov passerade. Edge provade två konton och en gäst genom slutresultat med lokal Supabase och en separat PostgreSQL-databas. Återkallelse och kontobyte har riktade prov. Se [testloggen](TESTING.md).
* Beslutet om gästuppgradering genomförs i steget ovan. [ADR 0037](decisions/0037-guest-account-linking.md) beskriver alternativen och säkerhetsvillkoren. Gästdata länkas aldrig automatiskt.

## Lokala konton och privata profiler · 2026-12-15

* Lokal Supabase 3.6.0 är konfigurerad med PostgreSQL, Auth och Mailpit. En valbar startare kör Jackbox med lokala nycklar i processminnet. Docker Desktop behöver vara igång. Ingen molnanslutning krävs.
* Riktiga lokala prov passerade för registrering, e-postverifiering, inloggning, profil, adressbyte, lösenordsbyte, återställning och utloggning. PostgREST nekade läsning och ändring av andra kontons profiler. Edge provade registrering, e-postlänk, inloggning och profil genom webbgränsen.
* Kontoidentitet i spelserverns medlemskap är verifierad i steget ovan. Gästspel fortsätter separat tills ett säkert beslut om eventuell gästlänkning finns. Extern drift och fysisk mobilprovning är fortsatt öppna.

* Kontosidan har lösenordsbyte och adressbyte med återautentisering. Lösenordsbyte spärrar lokala sessioner. Adressbyte kräver en bekräftelse i samma inloggade session. Se [ADR 0035](decisions/0035-local-account-security.md).
* SDK-prov med mockad Auth, serverns HTTP-prov och Edge-provet för båda ändringarna passerade. Lokal e-postbekräftelse är verifierad med Mailpit. Extern e-postleverans återstår.

* En valbar loopback-integration binder Supabase SDK, privata PostgreSQL-profiler och en processlokal sessionslagring till webbens kontosida. Gästspel och mobilprovning är fortsatt fristående.
* HTTP-gränsen använder separata HttpOnly-kakor för session, verifiering och återställning. PKCE-lager, engångsflöden, ursprungskontroll, begränsning av försök och återkallning har lokala prov. Webbens Edge-prov använder en simulerad kontoserver.
* Konton aktiveras bara med uttrycklig lokal konfiguration. Sessioner försvinner vid serveromstart, även med ihågkomst. Gästdata länkas inte till konton. Ingen extern drift är aktiverad.
* Se [serverns instruktioner](../apps/server/README.md) och [ADR 0034](decisions/0034-local-account-adapter.md) för start och lokala begränsningar.

## Lokal spelserver och webbläge · 2026-12-15

* Mobilprovning är uppskjuten på Roberts önskemål. Lokal lobby har kopierbar inbjudningslänk, förifylld rumskod, lokalt smeknamn som kan glömmas och tydlig anslutnings- och startstatus. Länken gäller endast datorn vid loopback-drift.
* Nästa arbete utanför mobilprovningen gäller konton och e-post i en separat testmiljö. Val av extern drift och eventuell publicering behöver Roberts beslut.

* Den lokala API-processen använder PostgreSQL för rum, sessioner, kvitton, ritjournaler och deadlinejobb. Gästtoken utfärdas av servern. Webbens lokala session skyddas med en krypterad HttpOnly-cookie.
* Rita & rösta och Ritstafett har serverstyrda faser, frysta bilder, resultat och galleri. Närvarokontrollen hanterar återanslutning och värdbyte. Livevisning skickar behörighetskontrollerade bildkompositer.
* Windows-startaren skapar ett separat lokalt kluster med SCRAM och DPAPI-skyddade hemligheter. Se [lokal start](../apps/server/LOCAL_SETUP.md). Riktig PostgreSQL och separata webbläsarkontexter har provats. Testkommandon och begränsningar finns i [testloggen](TESTING.md).
* Motivbanken innehåller 508 unika svensk-engelska motiv med separata vuxenmarkeringar. Språk och barnvänlighet behöver extern granskning före publicering.
* Spelvyn återanvänder ritstudions redigerare med serverlagrade ändringar och behörighetsstyrda lager. Riktade prov av redigering och återläsning passerade mot lokal PostgreSQL och Edge.
* Galleriurval sorteras och filtreras före sidindelning. Värden styr urvalet. PNG och hela sessionens ZIP kan hämtas under gallerifasen. Ett behörighetsprov omfattar 145 bilder och ett aktivt filter.
* Kategoriformuläret sparar nu rätt ID. Servern avvisar ogiltiga urval före spelstart. Formulärprov och serverns modultester passerade efter rättningen.
* Ett fullständigt Edge-prov mot PostgreSQL passerade genom röstning, reaktioner, resultat, priser, galleri och ZIP samt stafettens två steg.
* Avslöjanden visar poäng och reaktioner. Rithistorik kontrollerar operationens ägare och lagerbehörighet. Borttagning, sammanslagning, omordning och låsning avslutar spelvyns ångrahistorik. Se [ADR 0033](decisions/0033-gallery-and-history.md).
* Nästa steg är verifiering på fysisk mobil och målutrustning, särskilt pekinmatning, livevisningens belastning och bildfrekvens. Konton, e-post och extern drift återstår och kräver val av driftmiljö.

## Tidigare lokal fortsättning efter Roberts godkännande · 2026-12-15

* Lokal API-process, PostgreSQL-repository och deadline-worker är kopplade. Rum, kvitton och sessionsstart lagras transaktionellt. Servern verifierar gästidentitet och projekterar medlemsdata. Isolerade PGlite-prov täcker återförsök och deadlines.
* Ritlagring återspelar validerade journaler och renderar frysta PNG-bilder på servern. Tilldelning, deadline och lager kontrolleras. Stafettens överlämning bevarar tidigare frysta bidrag. Strukturella klientoperationer är tills vidare spärrade i servern.
* Rita & rösta har beslutade bortfallsregler, öppet avslut, resultat, priser och sidindelat galleri. Ritstafetten har avslöjande, slutomröstning och galleri. Se [ADR 0032](decisions/0032-session-results.md).
* Nästa verifiering gäller riktig PostgreSQL, fullständig webbläsarkoppling och livevisning av pågående drag. PGlite är en isolerad testmiljö och verifierar inte nätverksanslutning eller samtidiga PostgreSQL-processer. Ingen extern drift är aktiverad.

## Tidigare lägesbild före serverbeslutet · 2026-12-15

* Nästa beslut från Robert gäller serverdrift enligt [ADR 0003](decisions/0003-server.md). Förslag är en beständig lokal API-process med Postgres och återstartbar deadlinekö. Alternativet är en hanterad schemaläggare som måste klara samma tids- och återställningsprov. Ingen drift eller publicering startas.
* För full slutpresentation behövs kontrakt för resultat, priser, galleri och stafettens steg. Robert behöver också fastställa poäng vid utebliven bild eller röst, samt avslut för öppet rundantal. Se [spelregler](GAME_RULES.md). Lokala pluginprov bevarar rådata tills reglerna är beslutade.

* Ritstafettens lokala GamePlugin går genom beskrivning, ritning och steg till relayReveal. Modulprov 6/6 passerade. Bildspel, slutomröstning och serverbehörighet återstår. GameView saknar presentationsdata för relayReveal.
* `pnpm --config.verify-deps-before-run=false check` passerade hela arbetsytans lint, typkontroll, bygge, modulprov och isolerade databasprov. Edge kördes separat med 65/65 godkända webbprov och 1/1 IndexedDB-prov.

* Rita & rösta har en lokal GamePlugin-session med fasta rundantal, rotation och bevarade runddata fram till finalResults. Modulprov 18/18 passerade. Slutrankning, priser, galleri och öppet avslut återstår. Vid saknad fryst bild behöver servervärden återförsöka deadlinejobbet.

* Ritstafettens lokala planering täcker gemensamt och parallellt läge för 2–12 deltagare. Handoff validerar tilldelning, tid och frysta referenser. Modulprov 5/5 passerade. Atomär lagring, lagerlås, serverfaser och presentation återstår.
* Webbens fulla Edge-serie passerade 65/65 efter korrigerade studioprov. Det separata IndexedDB-provet passerade 1/1.

* Rita & rösta har lokala hjälpare för fryst väljarrotation, tre unika filtrerade motiv, bekräftelse och tidsstyrt reservval. Röster och reaktioner valideras mot betrodd fas och behörighet. Modulprov 14/14 passerade. Atomär lagring, komplett spelplugin och serverkvitton återstår.

* Lokal faslogik i game-engine hanterar paus, återupptagning, revisionsskydd och förfallna övergångar med FakeClock. Modulprov 5/5 passerade. Serverlås, kvitton och beständig schemaläggare återstår.
* Drawing-sync har en lokal mottagare med behörighetskontroll, hashkontroll, dubblettskydd och återhämtning vid revisionslucka. Motorns journaladapter har verifierats med riktiga pixlar och metadata. Modulprov 5/5 passerade. Livepreview, transport och serverbehörighet återstår.
* Awards har lokal poängsummering och bildpriser med exakta delade placeringar. Modulprov 2/2 passerade. Personliga priser, sessionsrankning och serverbehörighet återstår.

* Lokala studioprojekt har ett versionsmärkt filformat och IndexedDB-lagring med versionskontroll. Webbstudion har projektlista, autosparning och återöppning i samma flik. Import skapar en självständig kopia. Studiomodulen passerade 9/9 tester, IndexedDB-provet 1/1 i Edge och fem riktade webbläsarprov passerade. Fysisk kvotbrist och processkrasch återstår. Se [ADR 0029](decisions/0029-local-studio-projects.md).

* En privat profilpanel använder befintlig Profiles-port för namn, språk, ljud och ritläge. Riktig kontokoppling återstår.

* Det lokala ritprovet minns gästens enkla eller avancerade läge i webbläsaren. Ett ogiltigt värde återgår till enkelt läge.

* En lokal kontopanel och flödeskontroller använder befintligt AuthGateway. Ingen riktig autentisering eller e-postleverans är ansluten.

* Färgpanelen har RGB-reglage som bevarar alfa och delar färg med HEX och palett. Förhandsvisning och tillämpning av filter använder en gemensam session med revisionskontroll.

* D03 provar 100 blandade operationer med historik, journalåterläsning och förgrening. Panelernas placering och synlighet använder en gemensam hjälpare i drawing-ui.

* D03 visar en varning vid 75 procent av journalgränsen. Faktisk RAM-budget och målutrustning återstår att mäta. Avancerat läge kan ordna och dölja verktygs-, färg- och historikpaneler.

* D08 har lokal checkpoint för pågående frihandsstreck och former med ägarskydd och återställning. Fysisk mobil och serversynk är fortsatt öppna. Se [ADR 0027](decisions/0027-local-stroke-checkpoints.md).

* Textdialogen kontrollerar typsnittets tecken före placering och behåller historiken vid avvisning. Befintliga journaler läses enligt tidigare regler.

* D09 har lokalt skydd mot externa filer och bilder via klippbord och släpp. Edge provar skyddet och intern lagerdragning. Tävlingsserverns behörighetskontroll återstår.

* Enkelt läge väljer ett synligt olåst lager när det finns. Annars visas en uttrycklig åtgärd för att skapa lager eller öppna avancerat läge vid lagergränsen. Lägesbyte ändrar inte dokumentet.

* Oskärpa stöds lokalt i engine 0.9 med alfaviktat boxfilter. Modul- och Edge-prov täcker filterordning, förhandsvisning, historik och återläsning. Målutrustning är fortsatt öppen.

* Pixelkonst stöds lokalt i engine 0.8 med ordnade spatiala filter och begränsad rastercache. Prov täcker alfa, historik, journal och export. Stora dokument kan kräva betydande tillfälligt minne och tid.

* Starka färger stöds lokalt med engine 0.7. Förhandsvisning, intensitet, historik och journalåterläsning provas. PNG-export använder även lagrens blandningslägen.

* Lokal lagerblandning stöder Normal, Multiply, Screen och Overlay med engine 0.6. Ändrade rasterområden kan omkomponeras separat. Prestanda för blandningslägen på målutrustning är ännu inte mätt.
* Lager- och filterpaneler kan visas, döljas, ordnas och få fördefinierade bredder i avancerat läge. Valen sparas separat från ritningen. Fri positionering återstår.

* Enskilda filter kan tas bort på olåsta lager i lokala dokument med engine 0.5. Modul- och riktat Edge-prov täcker historik, kvarvarande filter och återställning. Äldre dokument behåller tidigare funktioner.

* Kontrast och invertering kan dela kanaluppslagning. Byteprov täcker 256 värden och blandad filterordning. Målutrustningens bildfrekvens är fortsatt öppen.

* Webbens lokala ritprov varnar vid navigering när journalen väntar eller sparning misslyckats. Efter lyckad sparning tas varningen bort. IndexedDB-provet täcker två samtidiga divergerande journaler. Studio i minnet fortsätter varna efter ändring.

* Lokal kontrast är integrerad med engineVersion 0.4 och versionsspärr. Journalskrivning verifierar befintlig hash och jämför hela posten i transaktionen. Lokal lobby blockerar start när en aktiv spelare är frånkopplad och nekar kommandon från frånkopplade aktörer. Edge-proven använder lokal IndexedDB respektive minnesmockad lobby.

* Lokal sepia är tillagd som förslag i engine 0.3 med versionsspärr för äldre dokument. Modulprov och riktade Edge-prov täcker pixelvärden, historik och återställning. Serversynk och prestanda på målutrustning återstår.

* En lokal penselmarkör visar storleken i dokumentets skala och följer zoom och verktygsval. Modulprov och riktat Edge-prov täcker markörens beteende utan dokumentändring.

* Tvåfingers zoom och panorering är kopplade till webbeditorn. Ett lokalt Edge-prov kontrollerar att ett avbrutet streck inte sparas och att nästa enskilda pekdrag fungerar. Peklayout provas i porträtt och landskap. Lagerflytt återför fokus till lagerväljaren när flyttknappen spärras. Fysisk pekskärm är fortsatt öppen.

* Roberts beslut sätter högst 10 lager per dokument. Schema, motor och editor tillämpar gränsen. Duplicering och borttagning är journalförda och har modul- och Edge-prov. Nya prestandamål omfattar högst 10 lager. Äldre dokument med fler lager avvisas utan ändring. Fysisk mobil och stabila 60 FPS är fortsatt öppna.

* Space och drag över fokuserad rityta panorerar utan ritoperation. Fokus, pekaravbrott och städning täcks av modulprov och ett riktat Edge-prov.

* Ctrl och mushjul zoomar kring pekaren över ritytan inom 100–400 procent. Vanlig scroll lämnas fri. Riktat Edge-prov kontrollerar att historiken bevaras.

* Webbeditorn kan växla helskärm med Fullscreen API och visar stöd eller fel på båda språken. Dokumentet behålls vid växling. Riktade prov täcker webbläsarens externa avslut och saknat stöd.

* Escape avbryter ett pågående drag utan historikändring. Skrivskyddad förhandsvisning har tangentbordsfokus vid öppning och återför fokus vid stängning. Lokala Edge-prov täcker avbrott och återöppning.

* Lokal studiorutt använder studions dokumentvärd och gemensam editorsession. Webbläsarprovet kontrollerar ritning, språkbyte, läge, historik och PNG-pixlar utan IndexedDB-anrop. Bilden finns endast i minnet. Projektformat, projektlista och automatisk återställning återstår.
* Studions nya ritning kräver bekräftelse när den aktuella bilden ersätts. Edge-provet kontrollerar avbryt, ny tom historik och bevarat språk.
* Storleksgenvägarna plus och minus är kopplade till webbens storleksreglage. De följer gränserna 1–100 och ändrar ingen ritoperation. Genvägar i textfält lämnas åt inmatningen.
* Studions nya ritning kan välja validerad bredd och höjd. Edge kontrollerar avvisad för stor bild, rätt bildförhållande och PNG-mått.
* Studion varnar vid navigering bort från en ändrad minnesritning. Bekräftad ny ritning går via den egna dialogen.

* Klar/verifierat på `main`: mellanlager-snabbvägen, opak täckningspruning, exakt LUT för verifierat enfärgade fyllningar, radvis omkomposition efter drag, spårning av delfyllning, begränsade tabeller för korrigerade tvåfärgade rader, brush-guard och kartgräns på 32 768 pixlar. Ritmotorns `check:module` passerade 95/95 både före och efter integration. Edge-profilen `D05_PROFILE=continuous` passerade efter integration för 1/2/4/8 färger, 5/10/20 lager och sen tredje färg; kontrollpixlar matchade exakt. Mätningarna är syntetiska på Edge 159 och varierar mellan körningar. Render-p95 har utstickare över 80 ms; fysisk mobil, äldre hårdvara och stabil 60 FPS är inte verifierade. Brush-guarden skannar fortfarande inte penselintervallen. `D05_PROFILE=stages` visade tidigare att Canvas-publicering ligger under 1,5 ms och radkorrigering dominerar kvarvarande tid.
* Ny Edge 159-körning av `D05_PROFILE=input` med penselkurva vid 5/10/20 lager gav fallback-render p50 9,3/11,0/15,9 ms och p95 23,1/36,0/28,8 ms. Kandidatvägen gav byteidentiska bilder och samma penselreservväg, men p95 varierade 32,2/28,2/37,2 ms. Detta är en enda syntetisk desktopserie; ingen optimering eller stabil 60-FPS-nivå har verifierats. Se ändringshistoriken för metod.
* Integrerat på `main` i commit `ee25161`: lokal multiplayer-fixture och Playwright-prov med två separata Edge-kontexter. Efter integration passerade `pnpm --filter @jackbox/multiplayer run check:module` (20/20) och `pnpm --filter @jackbox/multiplayer run test:browser` (1/1). Webbeditorns `pnpm --filter @jackbox/web run test:browser` passerade (13/13). Klienterna delar mockad rumsvy, går igenom Ready/Start-konsensus och återansluter efter frånkoppling med samma PlayerId. Provet skapar ingen spelsession och verifierar inte backend, autentisering eller nätverk. Inget har pushats. `.gitignore` och `AGENTS.md` har separata lokala statusändringar och ska inte committas.
* Hinder: `apps/server` är fortfarande en placeholder utan runtime. Repon saknar lokal Supabase-konfiguration; PGlite-proven gäller profil-RLS och verifierar inte multiplayer. Därför kan lobby och återanslutning inte provas mot en auktoritativ server ännu. Nästa serverprov kräver först ett godkänt server-/gatewayval. Fortsätt med självständiga desktop-editorprov under tiden. Fysisk mobil eller äldre hårdvara saknas också och är en öppen verifiering.
* Lokalt ritprov: ritmotorn och webben kan nu exportera den synliga kompositionen som PNG; Edge-proven kontrollerar faktiska bildbyte och nedladdning på 1920×1080. Detta uppfyller slutbildsdelen av D07, inte studioleveransen. Redigerbart projektformat, projektlista, öppna/importera och automatisk projektåterställning återstår.
* Enkelt/avancerat modeflöde ligger nu i återanvändbara `@jackbox/drawing-ui/mode` utan att ta emot eller ändra engine/canvas. Webbsidans Edge-prov kontrollerar samma canvas, pixlar, revision, språkbyte och undo/redo genom växlingen. Ett nytt D06-prov växlar läge mitt under ett pekardrag, verifierar en enda commit och testar undo/redo av det färdiga strecket. Full editor-komponent i drawing-ui är fortfarande öppen.
* Den lokala webbeditorn använder nu `@jackbox/drawing-ui/shortcuts` för de föreslagna verktygsknapparna och Ctrl/Cmd-historiken. Modul- och Edge-proven kontrollerar callback-mappning, textfältsskydd och allowlistad import. Mappningen är ett prototypförslag enligt ADR 0010, inte produktbeslut.
* Fas 2: lokal gråskaleprototyp på olåst lager är implementerad och verifierad med unit- och Edge-pixelprov för preview, avbryt, commit, undo/redo och språkbyte. ADR 0011 och kontrakt 0.2.0 är fortfarande förslag för lokal utveckling; nya dokument märks engineVersion 0.2, 0.1-data förblir läsbar och server-/synkaktivering väntar på godkänt beslut och kompatibilitetsförhandling. Pixelprofil, mobil och 60 FPS verifieras inte genom desktopprovet.
* `@jackbox/drawing-ui/history` styr nu tillgänglighet och handlingar för ångra/gör om i webbeditorn. Edge-provet kontrollerar att samma canvas och historik består genom lägesbyte och att tangentbord och knappar använder samma handlingar. Motorn äger fortsatt historiken.
* Verktygsväljare och zoom/panorering har flyttats till `@jackbox/drawing-ui/tools` och `viewport`. Webbprovet använder befintlig canvasadapter. Modulproven täcker ogiltiga val, zoomgränser, panorering och städning. Edge kontrollerar även pipett, text och dokumentkoordinater efter zoom.
* `@jackbox/drawing-ui/readonly` visar en renderkälla utan inmatningslyssnare och kan byta källa. Webbeditorns lokala förhandsvisning provar pixlar och att klick och historikgenvägar inte ändrar dokumentet. Behörig åskådarsynk återstår i fas 3.
* `@jackbox/drawing-ui/color` kopplar snabbpalett, fri färg, HEX och opacitet till RGBA. Edge-provet kontrollerar färgad pixel med alfa och att pipetten återgår till föregående verktyg. Ogiltig HEX bevarar föregående färg.
* `@jackbox/drawing-ui/tool-settings` binder bredd, formfyllning, tolerans och textstorlek. Modulprovet kontrollerar normalisering och städning, och webbproven kontrollerar utdata och ritresultat.
* `@jackbox/drawing-ui/tool-actions` fångar text och pipett före ritmotorns pekarhantering. Webbproven kontrollerar textvalidering, färgprov och koordinater vid zoom.
* `@jackbox/drawing-ui/layer-panel` renderar lagerkontroller med återställd fokusposition. Motorn validerar handlingarna, och Edge provar lås, opacitet, ordning och namnbyte.
* `@jackbox/drawing-ui/filter-panel` binder filterkontrollerna. Webbens lokala filterflöde hanterar fortsatt förhandsvisning, giltighet och tillämpning i motorn.
* `@jackbox/drawing-ui/controls` samlar verktyg, färg och inställningar i en gemensam bindning som webbeditorn använder. Modulprovet kontrollerar återgång från pipetten och suddets färgspärr.
* `@jackbox/drawing-ui/surface` samlar canvasvy, historik, läge och viewport i en livscykel. Webbprovet använder samma vy genom lägesbyte, och modulprovet kontrollerar städning.
* `@jackbox/drawing-ui/document` följer dokumenthändelser och historik från journal och motor. Delstreck vidarebefordras utan att skapa en ångringsenhet. Avregistrering provas vid återmontering.
* `@jackbox/drawing-ui/session` samlar dokument och rityta med historikstatus i en återanvändbar session. Webbeditorn använder sessionen med sin lokala motor och journal.
* Sessionen kan även äga verktygsreglage och pekarhandlingar. Modulproven kontrollerar att lyssnare tas bort vid stängning och initieringsfel.
* Studions lokala värd skapar validerade dokument i minnet och använder editorsessionen. Rita & rösta stänger lokal inmatning före PNG-export. Edge provar båda värdarna med samma motor. Projektformat, beständig studio och auktoritativ inlämning återstår.
* Ritmotorns tvåfärgade 1/2-ytprov ligger på 16,2–18,8 ms p95 och hel editor/mobil är inte mätt; 60-FPS-målet är inte stabilt visat. Ändringar över 1/2 yta, över 2 048 rader, fler färger och exponerade buffertar följer fortsatt exakt reservväg. Renderingsprestandaarbetet är inte klart.

**2026-12-13 · Robert godkände fas 0.** [Beslut och avgränsningar](PHASE_0.md). Grupp 1 utgår från bascommitten på main. Prioritera drawing-engine och dess första lokala prov före integration av övriga grenar.

**Fas 1:s lokala leverans är verifierad** på `5d92108`. Den tvåspråkiga basappen har en lokal gästingång och en rityta med penna, pensel, sudd, former, färg, fyllning, text och historik. Journalen återställs från IndexedDB. Den första profilmigrationen passerar i isolerad Postgres, och inloggning, återställning och ihågkomst provas med lokala testdubblar. Verifiering mot full lokal Supabase kvarstår för fas 2.

**Fas 2 pågår.** Lokalt verifierade tillägg omfattar pipett, ångringsbar rensning, zoom/panorering, värdbyte/rumslås/kick och lageroperationer i motorn (skapa, visa/dölja, lås, opacitet, ordning, namnbyte, ångra, spela upp och journalåterställning). Webbpanelen stöder lagerhantering och en lokal Invert-förhandsvisning med Original/avbryt och Tillämpa/ångra i ritprovet. Motorn kan förbereda ett exakt opakt underlag, begränsa mellanlager-preview till berörda rader, hoppa över innehåll som döljs av opak täckning och reducera verifierat enfärgade lager till en pixel-exakt 768-byte LUT. Små och diagonala ändringar, delfyllning och verifierade tvåfärgsintervall använder exakta radkorrigeringar; de tvåfärgade tabellerna sänkte p95 från 38–40 till 11,3 ms vid 1/8 yta och från 125–175 till 16,2–18,8 ms vid 1/2 i Edge 159. Större än 1/2 bildyta, över 2 048 rader, fler än två intervallfärger och exponerade buffertar går till korrekt reservväg. Dessa är syntetiska desktopprov; renderingsprestandamålet är inte klart eftersom mobil och stabila 16,7 ms inte är verifierade. Ett lokalt browserprov täcker nu två isolerade klientkontexter med Ready/Start och återanslutning mot minnesmock; backendstödd återanslutning återstår. Även bredare filterstöd, filter i spel/studio och e-postverifiering i en fullständig lokal testmiljö kvarstår. Se [ändringshistoriken](CHANGELOG.md).

Varje fas ska avslutas med fungerande, verifierbart resultat och git-commit; gå inte vidare genom att markera otestad funktion klar. Samordna kontrakt först. Profiler och åskådare ingår i första spelbara produktleveransen även om motorprototypen byggs innan backend. Alla 16 grundverktyg, båda editorlägena, lager, filter och spellägen ska finnas i produktmålet; etappindela föreslagna extra verktyg, aldrig tyst bortprioritera.

| Fas | Huvudmål | Startvillkor | Leveransgrind |
| --- | --- | --- | --- |
| 0 | Arkitektur och grund | Robert öppnar repo | Granskade ADR, publicerade contracts/fake clock/mocks, versioner, package-konfiguration, lint/typecheck/test skeleton och CI, server-deadline och permissions plan, budget; godkänd av Robert |
| 1 | Grundritmotor, lokal playground, app shell/design, auth data grund | fas 0 godkänd | Pixelkorrekt drawing core, tests, pen/pensel/sudd/former/färger/fyllning/text/undo lokalt; dokumentformat + journal + op events definierade, basapp med i18n och guest flöde, migrationer i test, login/reset/remember mock/implementation |
| 2 | Editor full core, avancerade lager/filter och studio; multiplayer/host parallellt | contracts och fungerande engine interface | 16 grundverktyg fungerar i editor, zoom/pan/touch, byt modes utan dataförlust, lager/filter och undo/redo, studio utan server, IndexedDB recovery. Två oberoende browser-klienter i rum med Ready/Start, role och reconnect. Konton + frivillig registrering e-post verifierad i test; ingen fysisk produktion |
| 3 | Synk och grundspelmotor | ritoperationer/snapshots + medlemskap + state machine | Liveåskådare ser penseldrag/alla committade ändringar, växlar bild, återhämtning; permissionstester med aktiv/åskådare. Serverdeadlines/paus och fryst final under två samtidiga klienter, inklusive ingen aktiv webbläsare |
| 4 | Rita & rösta komplett vertikal beta | fas 3 | Motiv 3+eget, timer, valrotation, finalinlämning, anonym bildröstning, reaktioner och poäng, host Next, priser, sessiongalleri, reconnect. Test med minst 2 aktiva och 1 åskådare |
| 5 | Ritstafetten (båda varianterna) + presentation | fas 3 och stabilt drawing/awards API | Gemensam och parallell i multi-clients, turmappning, lås/redigerbar, roller och snapshots, stegvis presentation, slutbilder, galleri. Återanvänd befintlig editor, enkel/advanced och spectator |
| 6 | Releasepolering/QA | fas 4–5 | Båda språk överallt, barnvänliga standarder, tillgänglighet, ljud, gallery/ZIP, GIF om godkänd, profile grund, 500+ tvåspråkiga kvalificerade motiv som mål; e2e på desktop/mobil, performance, permission, reconnect och databas. Dokumenterade scopebeslut kring övriga föreslagna verktyg |
| 7 | Godkänd privat publicering | Robert godkänner säkerhet/kostnad och test | Staging, konfiguration, privat inbjudan, 2–12 spelare verifierade inom realistiska kvoter och fallback; inga oanmälda betaltjänster |
| 8 | Permanenta tillägg och expansion | användarfeedback | Profiler/statistik/Hall of Fame, synkade studios, avanc. extra ritverktyg, egna motivbibliotek, Quiz och Tankeövningar |

* Neon finns som lokalt versionsmärkt kantfilter i engine 0.10. Motor och webb använder samma ordning för förhandsvisning, historik och PNG. Serversynk och fysisk mobilverifiering återstår.
* Pipetten kan läsa synlig bild eller aktivt lager. Aktivt lager läses med sina filter och sin pixelalfa, utan lageropacitet eller blandning.
* Textutkast kan redigeras före bekräftelse. Rotation och skalning av rålagret finns lokalt i engine 0.11. Reglage i editorn återstår.
* Transformreglagen är integrerade. Engine 0.12 sammanfogar intilliggande synliga olåsta normallager med full opacitet och utan riktade filter. Serversynk och fysisk mobilverifiering återstår.
* Engine 0.13 stöder lokala helbildsfilter efter lagerfilter och blandning. Fullbildsfiltrens prestanda på målutrustning och serversynk återstår.
* Engine 0.14 stöder lokal lagerförflyttning efter rotation och skalning. Lagerpanelen har dragordning och behåller flyttknapparna för tangentbord. Fysisk pekverifiering och serversynk återstår.

## Agentgrupper i ungefärlig ordning
* Grupp 0: arkitektur/samordnare (main), ensam ägare av shared contracts och root-konfig.
* Grupp 1: drawing-engine, web (inkl shared/ui och localization i tidig fas), multiplayer (kan skapa rena state tests/mocks), auth-profiles. Tilldela server/DB-ägare explicit.
* Grupp 2: drawing-ui (kan börja mot mock engine från fas 0, men integration efter motor), game-engine (server state machine), awards (rena scoring fixtures efter schema). Samordning för studio.
* Grupp 3: drawing-sync efter stabila ritoperationer och snapshots. Testagenten kan börja planera tidigare.
* Grupp 4: draw-and-vote och drawing-relay parallellt när API:er stabila, med mocks tills backend finns. Studio separat när editor stabil. Testagent integrerar efter varje merge.
* Grupp 5: integration/QA, prestanda, deployment plan. Ingen agent publicerar spontant.

Så snart en modul behöver ett ännu ej publicerat kontrakt, använd tillfälligt mock/fixture inom egen worktree utan att definiera konkurrerande shared API. Merge först kontrakt/grund, sedan paket i beroenderiktning; bygg/testa efter varje merge. Förslag: en renderer-miniprototyp med mobilpensel och lager/100 undo, mät minne innan stora bibliotek väljs.
