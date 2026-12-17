# Testning och acceptanskriterier

## Utträde under ritning · 2026-12-16

`pnpm --config.verify-deps-before-run=false check` och `pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:local-play-browser` passerade. Edge-provet kontrollerar att utträdesknappen ligger till höger om inlämningen och att utträde skickas från ritvyn. Serverprovet kontrollerar utträde och värdbyte i pågående rum. Fysisk flerspelarprovning återstår.

## Individuell återgång från galleriet · 2026-12-16

Webbprovet kontrollerar att värd, spelare och åskådare kan återgå var för sig och att en kvarvarande spelare fortfarande ser galleriet. Serverprovet kontrollerar bild- och ZIP-åtkomst efter värdens återgång samt att utomstående nekas.

## AFK och åskådarroll · 2026-12-16

Närvaroprovet med PGlite kontrollerar att automatiska livstecken inte räknas som input, att övertaliga inaktiva flyttas till åskådare, att värdskapet överförs och att minst två aktiva platser bevaras. Serverns arbetare kontrollerar tidsgränsen varje sekund. Fysisk webbläsarprovning återstår.

## Lämna rum · 2026-12-16

Ett webbprov kontrollerar att både värd och spelare får lämna och återgår till rumssidan för att skapa eller ansluta. Webben skickar nu det tomma payload-objekt som kommandokontraktet kräver. Ett serverprov med lokal PostgreSQL-simulator kontrollerar utträde och värdbyte i både lobby och pågående spel.

## Automatiska spelövergångar · 2026-12-16

`pnpm --config.verify-deps-before-run=false check` passerade med test av röstning, reaktioner, Redo, deadline och serverbehörigheter. `pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:local-play-browser` passerade i Edge och verifierade automatisk öppning av ritverktyget samt ritning och inlämning. Webbläsarprovet kördes utanför sandlådan efter att Edge inte kunde starta i sandlådan. Fysisk flerspelarprovning har inte genomförts.

## Jämförelse av växande och fast studiojournal · 2026-12-16

`$env:JACKBOX_STUDIO_HISTORY_COMPARE='1'; pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:studio-history-compare` aktiverar ett frivilligt lokalt Edge-prov. Det kör åtta 15-sekunderscykler per isolerad browserprofil. Varje cykel ritar, ångrar alla faktiska ångraenheter, kontrollerar återställda pixlar, stänger studion och mäter efter återöppning och GC. Den växande profilen behåller journalen. Den fasta profilen återställer exakt samma fil och metadata efter varje cykel. Båda börjar med samma sparade snapshot och ska ha samma antal ångringar per cykel.

Edge 159 passerade hela provet. Båda profilerna hade 14 ångraenheter i första cykeln och 4 i var och en av de följande sju. I den växande profilen ökade heapen efter GC från 3 985 148 byte vid cykel 1 till 4 027 356 vid cykel 8, en ökning med 42 208 byte. Journalen ökade samtidigt från 16 228 till 45 985 byte och från 30 till 86 operationer; versionen gick från 16 till 51. Den fasta profilen behöll samma 2 operationer, 1 464 byte, fingerprint och version 1 vid varje återöppnad checkpoint. Dess heap låg mellan 3 852 856 och 3 852 888 byte från cykel 1 till 8, en skillnad på 32 byte. Warmupvärdena vid cykel 0 skiljde sig mellan separata profiler och den fasta profilens heap sjönk efter första cykeln. Jämför därför trender inom respektive profil, inte de absoluta startvärdena.

Resultatet visar att heapökningen i denna körning följer den återställda historikens tillväxt jämfört med en fast journal. Det kan inte avgöra om annan minnesretention förekommer, isolerar inte canvasens native/GPU-allokeringar och bevisar inte läckage eller läckfrihet. Det säger inget om fysisk enhetsprestanda. Ett första fel i testet räknade musgester som ångraenheter; jämförelsen rättades att räkna faktiska tillgängliga ångringar och verifiera pixelåterställning. Den ursprungliga körningen misslyckades därför i testlogiken, inte med ett konstaterat produktfel.

Efter jämförelsen passerade `pnpm --config.verify-deps-before-run=false check` med arbetsytans lint, typkontroll, tester, bygge, prestanda-, modul-, databas-, bundle- och katalogkontroller. Webbläsarprovet körs separat eftersom det är frivilligt och tar flera minuter.

## Studions cykelprov · 2026-12-16

`pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:studio-soak` är ett frivilligt lokalt prov. Aktivera med `$env:JACKBOX_STUDIO_SOAK='1'`. Standardläget kör åtta cykler med 45 sekunders ritning per cykel. Varje cykel verifierar ändrade pixlar, ångrar strecken, jämför pixlar och navigerar via hubben till studion igen. Provet väntar på att det lokala projektet har sparats, kontrollerar att bilden finns kvar efter återöppning och mäter historikens operationer och filstorlek.

Med `JACKBOX_STUDIO_SOAK_IDLE=1` körs en separat kontroll med samma väntetider och navigering utan ritning. `JACKBOX_STUDIO_SOAK_PROBE=1` väljer två korta cykler för att kontrollera testmiljön. Återställ miljövariablerna efter körning.

Provet mäter sidans JS-heap efter GC och, på Windows, privata byte för webbläsarens processer. Samma punkter jämförs efter ångra eller väntan och efter återöppning. Processer och cache kan ändras vid navigering. Canvas- och GPU-allokeringar kan inte isoleras av dessa värden.

## Resultat från långtest · 2026-12-16

Edge 159 passerade åtta cykler med ritning och ångra på 424 sekunder. En separat kontroll utan ritning passerade samma antal återöppningar på 374 sekunder. Båda verifierade pixlar och navigering via hubben. Värdena nedan jämför samma mätpunkter från första till åttonde cykeln. Enheter är byte.

| Körning och mätpunkt | Heap första → sista | Processernas privata minne första → sista |
| --- | ---: | ---: |
| Ritning, efter ångra | 4 442 092 → 4 815 080 | 659 419 136 → 661 446 656 |
| Ritning, efter återöppning | 4 029 604 → 4 374 196 | 562 589 696 → 604 905 472 |
| Kontroll utan ritning, väntan | 3 630 600 → 3 635 996 | 493 367 296 → 476 200 960 |
| Kontroll utan ritning, efter återöppning | 3 600 096 → 3 600 532 | 545 132 544 → 523 923 456 |

Kontrollens heap låg i stort sett plant efter första cykeln, medan heapen efter ritning fortsatte uppåt. Detta är en signal att följa upp. Separata körningar och processers livscykel påverkar absoluta tal. Provet fastställer varken orsak, läckage eller läckfrihet. Nästa tekniska undersökning bör isolera editor och projektsparning och upprepa mätningen innan slutsats dras.

En instrumenterad Edge 159-körning bekräftade heapökningen och mätte `pagehide.persisted=false` och `pageshow.persisted=false` i alla åtta cykler. BFCache-frysning förklarar inte ökningen i denna navigeringsväg. Efter första cykelns 40 streck och 40 ångringar innehöll projektet 80 operationer, 42 281 byte och version 41. Dessa värden var oförändrade efter återöppning. Den korrigerade åttacykelkörningen verifierade att sparning slutförts och att journalversion, antal operationer och pixelbild består efter återöppning. En kort tvåcykelprobe med den slutliga kontrollen bekräftade även oförändrad filstorlek och fördelning av operationstyper.

Projektformatet behåller avsiktligt ångra/gör om-historik. Journalbudgeten har gränser på 8 MiB och 10 000 operationer. Därför kan heapökningen följa den växande redigeringshistoriken. Den separata kontrollen utan ritning planade ut i heap. Processminnet varierade mellan mätpunkterna. Resultatet visar en kvarvarande heaptrend vid ritning, men fastställer varken orsak eller läckage.

## Motivbank och språkgranskning · 2026-12-15

`pnpm test:catalog-qa` kontrollerar strukturen och kör fem syntetiska prov. Alla 508 motiv passerade. `node scripts/catalog-qa/audit.mjs --similar` gav inga förslag med verktygets gräns för ordöverlappning. Synonymer och olämpligt innehåll kan fortfarande undgå verktyget.

Serverns riktade prov kontrollerar barnläge, vuxenval, blandade kategorier, båda språken, unika val och uttömning. Lokaliseringsproven jämför även interpolationsvariablernas namn och antal i sex meddelandegrupper. Se [granskningsprotokollet](CATALOG_REVIEW.md) för kvarvarande mänsklig bedömning.

`pnpm --config.verify-deps-before-run=false check` passerade hela arbetsytan med lint, typkontroll, tester, bygge, prestandakontroll och databasprov.

## Lokalt nätverk, processminne och klientfiler · 2026-12-15

`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\server\tests\real-supabase\Run-LiveNetworkQa.ps1` passerade med lokal Supabase och en separat tillfällig PostgreSQL-databas. Provet använde 2, 5 och 12 ritare och lika många åskådare. Det lade till 25 ms per riktning och simulerade HTTP 503 enligt ett deterministiskt schema på 1, 3 respektive 5 procent. Högst fyra läsningar kördes samtidigt. Median och p95 var 62,35 och 137,21 ms, 62,81 och 303,06 ms samt 77,91 och 365,15 ms. Slutrevision 1 och upprepade bilder stämde. Provet mäter lokal HTTP med simulerade fel, inte verklig paketförlust eller flera fysiska enheter.

`JACKBOX_PROCESS_MEMORY=1` aktiverar `pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:process-memory`. På Windows passerade 180 sekunder i isolerad Edge med 664 korta streck och 13 mätpunkter. Privat minne gick från 442 896 384 till 392 794 112 byte och arbetsmängden från 560 271 360 till 592 330 752 byte. Arbetsmängden kan dubbelräkna delade sidor. Antalet processer kan ändras under provet.

För GPU-processen rapporterade Windows dedikerat minne från 163 201 024 till 107 634 688 byte och delat minne från 10 190 848 till 26 791 936 byte. Räknarna gäller process och adapter och anger inte canvasens egna allokeringar. [Microsoft beskriver möjliga felvärden](https://learn.microsoft.com/en-us/troubleshoot/windows-client/performance/gpu-process-memory-counters-report-wrong-value). Saknade räknare redovisas som otillgängliga. Provet visar ingen långsiktig läckfrihet. Återställ miljövariabeln efter körning.

`pnpm --config.verify-deps-before-run=false test:browser-assets` passerade två syntetiska prov och skannade 76 byggda klientfiler utan fynd. Skannern söker kända textmönster och privilegierade JWT. Kodade värden och dynamiska externa resurser kan undgå kontrollen.

`pnpm --config.verify-deps-before-run=false check` passerade arbetsytans lint, typkontroll, tester, bygge, prestandakontroll, databasprov och klientfilskanning.

## Ljud och tillgänglighet · 2026-12-15

`pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:polish-browser` bygger webben och provar spelljud samt studions tangentbordsdialog i Edge eller Chrome. Ljudprovet använder simulerad Web Audio och kontrollerar aktivering, nedräkningssignal, omladdning och sparad volym. Dialogprovet kontrollerar fokus, Tab och Escape med reducerad rörelse. Faktiskt ljud och skärmläsare är oprövade.

Lokaliseringens modulprov kontrollerar att svenska och engelska har samma nycklar och att värdena är ifyllda i sex meddelandegrupper.

Poleringssviten omfattar även återanslutning av gäst efter simulerat serveravbrott och Ready via tangentbord. `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\server\tests\real-supabase\Run-RoomLoad.ps1` passerade med tolv identiteter och en separat lokal PostgreSQL-databas. Provet omfattade samtidiga anslutningar, närvaro, återanslutning, redo och start. I ett lokalt prov tog 331 anrop p95 75,5 ms och högst 106,7 ms. Resultatet ger ingen kapacitetsgaranti för extern drift. Databasen rensades. Utan startaren hoppas detta prov över.

`pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:browser` passerade 65/65 i Edge. En tidigare körning från projektroten hittade ett arbetskatalogberoende i ett test och en tillfällig timeout vid studioladdning. Sökvägen rättades och det berörda provet passerade tre riktade omkörningar samt hela sviten.

Ett riktat Edge-prov av heartbeat kontrollerade fokus vid omladdning och fasbyte, status vid 503 och återkomst samt att osparad text finns kvar tills omladdning bekräftas.

## Ritmotorns desktopmätning · 2026-12-15

Det frivilliga provet körs med `D05_DESKTOP=1` och `pnpm --config.verify-deps-before-run=false --filter @jackbox/drawing-engine run test:browser`. Återställ miljövariabeln efter körning. Provet använder 1920 × 1080 pixlar, DPR 2 och 10,5 sekunders taktad musinmatning per lagerantal.

I Edge 159 på Windows var rAF p95 16,8 ms vid 1, 5 och 10 lager. Max var 16,9, 66,8 respektive 133,6 ms. Motorrenderingens p95 var 1,4, 2,3 respektive 3,1 ms. Antalet rAF-prover var 633, 629 respektive 626. Kontrollpixel och bytejämförelse efter omrendering passerade. Provet använde headless Playwright och syntetisk musinmatning. Stabil 60 FPS, fysisk penna, mobil och fullständigt processminne är fortsatt overifierade.

Hela studion kan mätas med `JACKBOX_STUDIO_PERF=1` och `pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:studio-performance`. Återställ miljövariabeln efter körning. Edge 159 på Windows gav rAF p95 16,8 ms vid 1, 5 och 10 målade lager. I slutprovet var max 17,2, 33,3 respektive 37,5 ms. Provet verifierade ändrade canvaspixlar vid 1920 × 1080 och DPR 2. Playwright levererade omkring 30 musrörelser per sekund, vilket begränsar slutsatserna om 60 Hz. Input till nästa rAF-callback mäter inte fysisk skärmpresentation.

Drawing-sync har även deterministiska prov för 1, 3 och 5 procents förlust, omordning, kort avbrott och kombinerade fel. Slutrevision och pixlar jämförs efter snapshotåterhämtning.

Treminutersprovet aktiveras med `JACKBOX_STUDIO_MEMORY=1` och `pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:studio-memory`. Återställ variabeln efter körning. Edge 159 på Windows tog 9 519 musrörelser. JS-heap efter GC gick från 3 669 116 till 4 743 700 byte. Slutstreck och ångra återställde kontrollsumman. Provet mäter inte canvas-, GPU- eller övrigt processminne och en körning visar ingen långsiktig läckfrihet.

`pnpm --config.verify-deps-before-run=false --filter @jackbox/web run test:live-recovery-browser` passerade i Edge. Lokal HTTP-polling provades med två korta 503-avbrott, ett enstaka fel under 25 anrop, 250 ms fördröjning och slutlig nekad åtkomst. Den gamla bilden tömdes, senaste PNG återkom och 403 stoppade hämtningen. Det separata spelprovet kontrollerade även ritvyns återhämtning utan navigering vid 503. Verklig nätverkslatens över flera enheter återstår.

## Gästuppgradering · 2026-12-15

`pnpm --config.verify-deps-before-run=false check` passerade för arbetsytan med lint, typkontroll, tester, bygge och prestandakontroll.

`apps/server/tests/guest-link.test.ts` provar överföring, konflikter, återförsök, behörighet och återställning vid databasfel i isolerad PGlite. Webbproven täcker förhandsvisning, bekräftelse och spärrad åtkomst. PGlite verifierar inte låsning mellan separata PostgreSQL-anslutningar.

`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\server\tests\real-supabase\Run-BrowserGuestLink.ps1` passerade med Edge, lokal Supabase och en separat PostgreSQL-databas. Provet spelade som gäst, skapade konto, bekräftade överföring och läste historik med tolv samtidiga privata PNG-hämtningar. Testdata rensades.

`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\server\tests\real-supabase\Run-GuestLinkLocks.ps1` passerade med separata PostgreSQL-anslutningar. Provet kontrollerade båda låsordningarna, rollback och spärrad gäståtkomst. Testdatabasen rensades.

## Konton i spelrum · 2026-12-15

* `pnpm --config.verify-deps-before-run=false check` passerade med lint, typkontroll, bygge och modulprov.
* `apps/server/tests/account-game-access.test.ts` provar två konton och en gäst i ett isolerat rum genom start, ritning, röstning och slutresultat. Provet kontrollerar även nekad korsåtkomst, förfalskad referens och återkallad session.
* `pnpm --filter @jackbox/web run test:account-browser` passerade 2/2 i Edge med simulerad API-server. Konto och gäst använde separata kontexter. Återinträde och utloggning provades.
* `.\scripts\Test-LocalAccounts.ps1 -SkipBuild` passerade mot lokal Supabase. Konto skapade rum, ett annat konto nekades före anslutning och lösenordsbyte spärrade spelreferensen. Speldata låg i tillfällig PGlite. Testkonton rensades.
* `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\server\tests\real-supabase\Run-BrowserGame.ps1` passerade i Edge med två riktiga lokala konton och en gäst genom ritning, röstning och slutresultat. Provet använde en separat PostgreSQL-databas och kontrollerade poängen. Testdatabasen och testkontona rensades. Kör efter bygge med lokal Supabase igång.
* Fysisk mobil och extern drift återstår.

## Lokala konton och privata profiler · 2026-12-15

Riktig lokal Supabase 3.6.0 med Mailpit, Auth, PostgreSQL och PostgREST har verifierats. `.\scripts\Test-LocalAccounts.ps1` provar registrering, verifiering, inloggning, profil, RLS mellan två konton, adressbyte, lösenordsbyte, återställning och global utloggning. Testkonton har slumpmässiga adresser och raderas efter provet.

Med `.\scripts\Start-LocalAccounts.ps1` igång passerade även `.\scripts\Test-LocalAccounts.ps1 -Browser` i Edge genom registrering, e-postlänk, inloggning och profiländring. Startaren provades från stoppat läge och stoppade sin egen Supabase-miljö med bevarade volymer. Docker måste vara igång.

Lösenordsbyte och adressbyte provas med SDK och mockad Auth. Proven kontrollerar felaktigt nuvarande lösenord, återkallning av andra sessioner, PKCE och att adresskoden bara får slutföras i rätt session. Edge-provet täcker formulären och återgången med simulerad kontoserver.

Supabase SDK körs med mockad HTTP. Proven kontrollerar verifierad identitet, PKCE-lagring, kodutbyte, återställning och återkallning. Sessionsvalvet provas med riktig SDK och isolerade flöden. Serverproven kontrollerar ursprung, kakor, återanvändning, hastighetsgränser och profilbehörighet. Profiladaptern provas mot migrationen i PGlite.

`pnpm --filter @jackbox/web run test:account-browser` passerade i Edge med simulerad kontoserver. Provet omfattar inloggning, profiländring, verifiering och lösenordsåterställning via webbproxyn. Ett separat HTTP-prov kör SDK:n med mockad Auth och kontrollerar att återställning spärrar sessioner. Riktig e-postleverans och Supabase Auth är ännu inte verifierade.

## Lokal spelserver och webbläge · 2026-12-15

Inbjudningsprov kontrollerar giltig och ogiltig kod, att öppning saknar sidoeffekter på medlemskap, kopiering, sparat och glömt smeknamn samt startknappens beredskapsvillkor. `pnpm --filter @jackbox/web run test:local-play-browser` passerade i Edge med mockad spelserver.

Hela arbetsytans `pnpm --config.verify-deps-before-run=false check` och det separata PostgreSQL/Edge-provet passerade efter lobbyändringarna. PostgreSQL-provet kördes utan utdataomdirigering eftersom omdirigering kan hålla Windows-processens rör öppet.

`pnpm --filter @jackbox/server run check:module` provar SQL, autentisering, behörighet, deadlinejobb, ritning, livevisning och närvaro med isolerad PGlite. `pnpm --filter @jackbox/web run test:local-play-browser` provar det lokala spelläget i en webbläsare.

Proven i `apps/server/tests/real-postgres/` kräver en separat loopback-databas och `JACKBOX_TEST_PG_URL`. `verify.mjs write` provar samtidiga anslutningar och kvitton. Efter databasomstart provar `verify.mjs read` beständighet och återställning av deadlinejobb. `http-smoke.mjs` och `browser-smoke.mjs` provar API respektive två webbläsarkontexter mot riktig PostgreSQL. Använd aldrig en databas med egna data för dessa skrivande prov.

Windows-startaren kan provas tidsbegränsat med `.\scripts\Start-LocalGame.ps1 -SkipBuild -RunSeconds 3`. Fysisk pekinmatning och prestanda på målutrustning återstår att verifiera.

Standardstarten med `-RunSeconds 3` och fullständigt bygge passerade. Separata PostgreSQL 17.12-prov täckte omstart, samtidiga kvitton och två Edge-klienter. Reläprovet valde parallellt läge och lämnade två beskrivningar genom webbgränssnittet. Den lokala motivbanken provas för unika ID och texter, kategorier och vuxenmarkeringar.

`pnpm --filter @jackbox/web run test:browser` passerade 65/65 i Edge utanför kommandosandlådan. I sandlådan kunde Edge inte starta. `pnpm --config.verify-deps-before-run=false check` passerade efter integration av spelredigeraren. Det separata IndexedDB-provet passerade 1/1.

`.\apps\server\tests\real-postgres\Run-BrowserSmoke.ps1` skapar ett tillfälligt SCRAM-skyddat PostgreSQL-kluster och provar två Edge-klienter. Provet täcker avancerade lager, filter, återladdning, inlämning och skyddade lager genom två stafettsteg. Klustret stoppas och testkatalogen städas efter körningen.

Serverns galleri- och ZIP-prov kontrollerar urval före sidindelning, export av hela sessionen trots aktivt filter samt nekad åtkomst för utomstående och under tidigare faser.

`pnpm --config.verify-deps-before-run=false check` passerade efter galleriintegrationen med lint, typkontroll, bygge och arbetsytans modul- och databasprov.

Ett webbläsarprov upptäckte att sparade kategorier fick fel värde. Formuläret skickar nu kategoriernas ID och servern avvisar okända, dubbla eller otillräckliga kategorier före start. Riktade prov täcker formulärvärden och serverns validering.

Efter rättningen passerade hela `Run-BrowserSmoke.ps1` mot riktig PostgreSQL och två Edge-klienter. Rita & rösta provades genom röster, reaktioner, resultat, priser, galleriurval och ZIP-nedladdning. Stafettens två steg med skyddade lager passerade också.

D07 provar redigerbara projekt med `pnpm --filter @jackbox/drawing-studio run check:module`. Efter bygge av studio och webb provar `node --test games/drawing-studio/tests/project-store-browser.mjs` IndexedDB i Edge eller Chrome med två flikar, versionskonflikt, korruption och borttagning.

Lokala modulprov för game-engine kontrollerar deadlines, paus, återupptagning och gamla jobb med FakeClock. Drawing-sync provar revisionsluckor, dubbletter, hashfel och återkallelse med testviewer. Awards provar exakta poäng, delade bildpriser och dubbla röster. Kör respektive pakets `check:module`.

Drawing-sync har även ett integrationsprov med motorns journalviewer och pixeljämförelse. Rita & rösta provar motivval, deadline, röster och reaktioner. Ritstafett provar den frysta ringplanen för 2–12 deltagare. Dessa prov använder lokala betrodda adaptrar.

A04 provar profilpanelens validering, omladdning och rensning vid fel konto-ID med en injicerad profilport.

D02 provar att gästens redigeringsläge bevaras vid omladdning och att skadad lokal inställning ger enkelt läge utan ändrad ritning.

A01–A03 provar kontoflödet med injicerad gateway, inklusive nekade samtidiga anrop och tömning av lösenordsfält. Riktig verifiering och e-postleverans kräver separat miljö.

Färgkontrollernas RGB, HEX och alfa provas tillsammans. Filteruppgifter provar avbruten och inaktuell förhandsvisning samt tillämpning. Webbproven täcker kopplingen till motorn.

D03 provar 100 blandade lager-, text-, fyllnings-, filter- och rensningsoperationer genom ångra, gör om, återläsning och förgrening. Panelhjälparen provas med fokusfallback och enkelt läge.

D03 provar journalbudgetens byte- och operationsgränser samt ogiltiga mätvärden. Journalstorlek mäter inte RAM. D04 provar panelordning och synlighet genom lägesbyte och återställning.

D08 provar streck- och formutkast i IndexedDB med ägarbyte, konflikt, avbrott och fler än 512 punkter. Edge provar tidsstyrd checkpoint, stängd flik, återställning, ångra och rensning vid Escape.

D01 provar typsnittets teckenstöd efter Unicode-normalisering. Edge kontrollerar att okända tecken avvisas före commit och att giltig text kan ångras.

D09 provar att fil och bild i klippbord eller släpp blockeras, att vanlig textklistring tillåts och att intern lagerdragning fungerar.

D02 provar enkelt läge med låsta och dolda lager. Edge kontrollerar att ritning stoppas, att ett nytt lager kan skapas och att historiken består.

D04 provar lokal lagerförflyttning och dragordning med pixelkontroll, avbryt och historik.

D05 provar helbildsfilter efter lagerfilter, lås, pågående drag, cache, historik och journal. Edge provar val, förhandsvisning och återgång.

D04 provar sammanfogning med alfa, lagerordning, lås, historik och journal. Edge kontrollerar bekräftelse, avbryt och pixlar.

Textutkast provas med ogiltig text, avbryt och historik. Lagertransform provas med transparenta kanter, filter, lås och journalåterläsning.

Pipettproven jämför aktivt lager med synlig sammansättning, inklusive alfa och filter. Edge kontrollerar återgång till föregående verktyg.

D05 provar neons kantfärger, alfa, versionsspärr, historik och återläsning. Ett riktat Edge-prov kontrollerar förhandsvisning och PNG.

D05 provar oskärpans klippta 7×7 fönster, alfa, filterordning, historik och återläsning.

D05 provar pixelkonstens block, alfa, filterordning, PNG, historik och journalåterläsning. Prestanda på målutrustning är fortsatt öppen.

D05 provar Starka färger vid olika intensiteter och genom historik och återläsning. D04 avkodar exporterad PNG för att jämföra blandade pixlar.

Panelordning och bredd provas efter omladdning och återställning. Pixlar, revision och historik ska vara oförändrade.

D04 provar lagerblandning med alfa, opacitet, historik och journalåterläsning. Panelproven kontrollerar synlighet, återställning och att bild och revision består vid omladdning.

D05 provar borttagning av ett av flera filter med pixelkontroll, fokus, ångra, gör om och återläsning i Edge. Motorns modulprov täcker versionsspärr, lås och ogiltiga index.

D05 kontrast provas med exakta färgbyte och versionsspärr. D08 kör `pnpm --filter @jackbox/drawing-engine run test:journal` efter rotbygget för att kontrollera korrupt hash och skrivskydd. R05 provar frånkopplad aktör och startkonsensus i minnesmocken.

D05 sepia provas med exakta färgbyte, versionsspärr, förhandsvisning, avbryt, historik och återställning. Riktade Edge-prov täcker även språkbyte.

D01 har ett riktat Edge-prov för markörens storlek, zoom och verktygsbyte utan historikändring. Modulprov kontrollerar även pekaravslut och städning.

Riktade D02 Edge-prov använder simulerad pekinmatning för tvåfingerszoom, avbrutet streck och nytt streck. Porträtt och landskap kontrolleras för pekytor och horisontell överströmning. D04 kontrollerar fokus efter lagerflytt. Fysisk mobil ingår inte.

Riktat D02-prov täcker Space och drag med textverktyget valt. Panorering ändrar vyn utan textplacering eller historik.

Det riktade D02-provet kontrollerar Ctrl och mushjul utan historikändring. Modulprov täcker pekarankare, gränser, hjulens enheter och vanlig scroll.

Det riktade D02-provet kontrollerar helskärm, extern avslutning, bevarad historik och lokaliserat besked när stöd saknas. Node-proven täcker även nekad begäran och avregistrering.

Riktade Edge-prov för D01 och D02 kontrollerar Escape under ritning, nytt drag efter avbrott samt fokusretur och återöppning av skrivskyddad förhandsvisning.

Studioruttens lokala Edge-prov ingår i `pnpm --filter @jackbox/web run test:browser`. Det kontrollerar ritning, språkbyte, historik och exporterade pixlar samt att IndexedDB inte öppnas. Beständig studio och fysisk mobil ingår inte.
Ett separat prov kontrollerar att avbryt bevarar historiken och att bekräftad ny ritning återställer den.
Edge-provet för storleksgenvägar kontrollerar reglage, gränser och att textinmatning och ritningshistorik lämnas orörda.
Storleksvalet i studion provas med ogiltig bildyta och export av 640×480. Enhetstester täcker dimensionsgränserna.
Navigeringsvakten provas med rena och ändrade dokument. Edge kontrollerar att avbruten navigering bevarar bilden.

Det lokala webbläsarprovet `pnpm --filter @jackbox/web run test:browser` bygger även värdarna för ritstudio och Rita & rösta. Provet kontrollerar PNG-signatur, dimensioner och att den stängda lokala editorn inte längre reagerar på historikknappen. Serverbehörighet och deadline ingår inte.

## Lokalt prov i fas 0

Kör i projektroten med versionerna i [ADR 0001](decisions/0001-local-toolchain.md). Ingen .env, tjänst, testdatabas eller nyckel krävs. `pnpm install --frozen-lockfile --ignore-scripts` installerar beroenden. Med redan fyllt paketlager kan `--offline` läggas till.

| Kommando | Kontroll |
| --- | --- |
| `pnpm lint` | Biome på kontrakt, tester och provskript. Även varning ger fel. |
| `pnpm typecheck` | Strikt TypeScript för samma TS-källor. |
| `pnpm test` | Node-testfiler i `shared/types/tests` inklusive exempelmotiv, testklocka, transport och stafettens ring. |
| `pnpm build` | Kompilerar kontrakt, deklarationer och Canvas-provet. Läser alla tre byggda paketingångar. |
| `pnpm test:performance` | Beräknar rådata och trafik för givna antaganden. |
| `pnpm check` | Samtliga fem steg ovan, sedan varje ansluten moduls `check:module`. Körs även i den förberedda CI-filen. |
| `pnpm test:canvas` | Efter bygge, isolerat pixelprov i lokalt installerad Edge på Windows eller Chrome på andra system. Se [mätprotokoll](decisions/0002-drawing.md). |

ID i testnamn visar koppling till scenarierna nedan. Ett prov av ett schema eller en testdubbel uppfyller bara en del av ett sådant scenario. [Granskningsunderlaget](PHASE_0.md) anger vad som körts. Kommande moduler behöver egna tester, Playwright med oberoende klienter, `test:e2e` när det finns ett flöde och isolerad testdatabas. Använd styrd klocka för deadlines. Rapportera miljö och faktiska kommandon.

## Grupp 1

Efter `pnpm check` kan gästflödet provas med `pnpm --filter @jackbox/web test:browser` i installerad Edge på Windows eller Chrome på övriga system. För manuell körning startar `pnpm --filter @jackbox/web preview` provrummet på http://127.0.0.1:4173/. Avsluta med Ctrl+C. Kör enbart pennans tester och bygge med `pnpm --filter @jackbox/drawing-engine run check:module`.

Varje leverans ansluter sitt lokala prov via paketets `check:module`. Roten bygger de gemensamma kontrakten först. Kör `pnpm -r --if-present run check:module` för enbart anslutna moduler efter bygget. Kontrollera i utskriften att rätt paket verkligen kördes. Tomma startpaket saknar skript. Webbläsarprov med lokal installation körs separat. Vid granskning av ritmotorn krävs ett pixelprov av den nya motorn. Det tidigare Canvas-provet mäter bara tekniken.

## Definition of Done
Krav kopplat till test-ID eller dokumenterat manuellt test. Funktionell test täcker både fel och lyckad väg, lint/typecheck/build gröna för relevanta paket, tvåspråkig text, tillgänglighet, inga direkta behörighetsbypass. Nytt kontrakt har schema och fixtures. Dokumentera failed/skipped tests. Samordnare kräver granskning och test efter merge, inte bara agentens rapport.

| ID | Scenario | Pass |
| --- | --- | --- |
| R01 | Skapa rum, gå med via kod och Discordkopierad länk i annan browser | Samma rum, unika nick, inget konto krävs |
| R02 | Tryck Start utan allas Ready/bekräftelse; lägg till spectator | Ingen för tidig start; spectator väntar ej |
| R03 | Någon byter roll/regler innan sista start | Startbekräftelser återställs; race med start atomärt |
| R04 | Vanlig spelare ändrar regler/poäng via direkt API | Nekas på server |
| R05 | Host lämnar/reconnect; rum låst/kick | Legitima reconnect, en host, kickad ej åter i skyddad kanal |
| R06 | Omladdning eller kort nätavbrott | Samma PlayerId, tidigare state, inga dubletter |
| A01 | Gäst skapar rum, ritläge, host, export | Samma kärnfunktioner som konto |
| A02 | Registrering, verifiering, resetpassword | Token verifieras; lösenord aldrig exponeras eller sparas i appkod |
| A03 | Kom ihåg på egen maskin / utan kryss | Avsedd sessionpersistens, utloggning, rensad data, utgånget token hanteras |
| A04 | Privata profiler, full RLS test matris | Enbart ägaren säkra data, e-post aldrig i room response |
| A05 | Gästuppgradering, dubbelförsök och annan gästs token | Data länkas endast till rätt identity, inga dubbletter |
| D01 | 16 grundverktyg på mus och touch | Verifierade pixlar/funktioner enligt DRAWING_ENGINE; ingen oavsiktlig scroll |
| D02 | Zoom, pan, hög-DPI och mobilrotation | Samma dokumentkoordinater och exporterade proportioner |
| D03 | 100 historikoperationer inklusive fill, text, filter, lager, clear | Ångra/redo återställer korrekt eller dokumenterad minnespolicy vid stress |
| D04 | Skapa/dölj/lås/reorder/opacity/sammanfoga lager | Rätt komposit, skyddade lager kan inte manipuleras, undo fungerar |
| D05 | Varje filter preview/commit på lager/hela bilden | Rätt effekt i fysiska pixlar; avbryt bevarar original |
| D06 | Byta editorläge mitt i drag och mellan färdiga operationer | Samma drag committas exakt en gång; dokument, pixlar, aktivt lager och historik bevaras |
| D07 | Lokal studio, spara/öppna redigerbart, PNG | Lager bevaras, final sammansättning korrekt, nätverk onödigt |
| D08 | Refresh, offline, crash under ritning | Rimlig senaste checkpoint och journal återställs; kvotfel tydligt |
| D09 | Försök importera extern PNG/SVG/clipboard under match | Nekas; endast intern bilddel där tillåtet |
| S01 | Åskådare byter mellan två ritare under ritning | Rätt snapshot, löpande drag, ingen gammal subscriptionsläcka |
| S02 | Lag, drop/duplicate/reorder ops, reconnect, olika zoom | Gap repaired, revisions/komposit matchar, ingen duplicate change |
| S03 | Aktiv försöker prenumerera på annans op/snapshot via network | Nekas även om ID är känt; host följer rollbegränsning |
| S04 | Åskådare skriver op, röst, redigerar slutbild | Write nekas, frivillig röst bara där tillåtet, bild frozen |
| S05 | Växla active→spectator→active samma runda | Server vägrar skriva; kan begära aktiv nästa tillåtna fas |
| G01 | 5 spelare, 5 rundor | Alla får välja en gång; 25 giltiga finalbilder när alla deltar |
| G02 | Tre förslag + egen, timeout, kategorier, reroll | Inga använda motiv; locale rätt; giltigt serverfallback |
| G03 | Tidsgräns även när inga klienter är online | Servertransition, ingen sen manipulation, återhämtning |
| G04 | Paus/resume, dubbel transition och tidigt Klar | Korrekt kvarvarande tid; exakt en overgang; fryst final |
| G05 | Anonym röstning, egen bild, out-of-range och dubbelröst | Behörighetskontroll, ett giltigt betyg 1..10 |
| G06 | Reveal, två olika reaktioner, toggle, två samtidiga requests | Distinkta counts, ingen självreaktion, fryser på Next |
| G07 | Åskådare/inaktiv avstår röst | Blockerar ej (host kan stänga); antal röstade transparent |
| G08 | Beräknad ranking, tie, noll röster, sena deltagare | Förväntat enligt godkänd regel, ingen felaktig avrundning |
| G09 | Kategoripriser, tie, noll kategori | Samma bild kan vinna mer, delad pris, noll hoppas över |
| G10 | Galleri, sortering, ZIP/PNG, rematch | Rätt 25 bilder och metadata, behörig export, ny session samma rum |
| T01 | Gemensam stafett N=2/5/12 | Varje deltagare beskriver/ritar en gång, endast tillåten skriver |
| T02 | Parallell stafett N=2/3/5/12 | En unik tilldelning/person/fas, N slutbilder, N steg, ingen korsläsning |
| T03 | Lås tidigare lager, kaosläge och skip | Skydd gäller server, bevarade snapshots även när tomt steg |
| T04 | Visa steg och instruktioner, slutbilder och GIF om scope | Rätt före/efter ordning och attribution, robust byte av bild |
| L01 | sv/en från start till röstning och stafett | Alla keys och fallback korrekt; hostens motivlocale separat |
| L02 | Tangentbord, skärmläsare, reduced motion, touch, ljud av | Tydlig fokus, kontrast, inga färg-only status eller tvingade ljudeffekter |
| SEC01 | Direkt API, annan roomId, känd drawingId, utgången session | Deny by default, inga metadata/signedURL-läckor |
| SEC02 | Stora/malformade ops, nick/prompt markup, race, retry | Validerat, begränsat, ingen exekverad text, inga dubletter |
| SEC03 | Kontrollera byggda bundles, Git, loggar | Inga service secrets, e-post eller privata tokens |
| SEC04 | Rensningsjobb / kontoexport / radering | Endast behörig, ingen borttagning av andra deltagares data |

## Prestanda och reproducerbarhet
Referensenheter: en vanlig Windows-dator och Androidtelefon representativ för äldre enheter; extra desktop/mobilbrowser där möjligt. Mät 1920×1080, 1/5/10 lager, text, fyllning, filter, 100 undo, 3 min kontinuerligt drag. Lokala mål 60 FPS och omedelbart penndrag; mät frame time p50/p95 och minne, ingen oändlig tillväxt. Live 2/5/12 ritare och åskådare, målvärde <500 ms över bra nät (median/p95 rapporteras), med realistisk bandbredd och stress. Utforska nätlatens, 1–5 % packet loss/transport disruptions, offline en kort stund; slutrevision matchar. Mät snapshot/ops-bytes och lagring per session för kostnadsestimat. Dokumentera faktisk maskin/browser, konfig och mätresultat. Om mål ej nås, besluta optimering eller informerad scope/limitjustering med Robert, inte låtsas benchmark godkänt.

## Blind ritstafett

Kontrollera individuellt motivval, samtidig tilldelning, ringens fullständighet för 2, 3, 4, 5 och 12 aktiva, skyddade tidigare bidrag, timeout, återanslutning och korrekt historik. Kontrollera även att befintliga stafettlägen fungerar. Kör modulproven och det lokala PostgreSQL-provet med fyra separata webbläsarkontexter enligt `apps/server/tests/real-postgres/Run-BrowserSmoke.ps1`.

Den 16 december 2026 passerade `pnpm --config.verify-deps-before-run=false check` och ett separat fyrklientsprov med Edge och lokal PostgreSQL. Provet kördes med `JACKBOX_BLIND_ONLY=1` och startaren ovan efter bygge av server och webb. Det kontrollerade överlämnade pixlar, låsta lager, omladdning, värdstyrd visning och galleri. Fysiska mobiler och nätavbrott mellan riktiga enheter ingick inte.

Efter motorversion 0.15 passerade även hela `apps/server/tests/real-postgres/Run-BrowserSmoke.ps1` med Rita & rösta, parallell stafett och Blind ritstafett. Helkontrollen hoppade över ett separat PostgreSQL-prov för tolv personers lobby eftersom det kräver egen startare. Ringflödet med tolv spelare kördes i modulproven.
# Ritverktygsrad och markering

Den 16 december 2026 passerade `pnpm --config.verify-deps-before-run=false check` och `pnpm --config.verify-deps-before-run=false test:canvas`. Serverns modulprov omfattade behörighet vid kopiering och ångra/gör om. Ett separat Edge-prov kontrollerade verktyg, färger, markering, rotation och lager.

`node --test apps/web/dist/apps/web/tests/browser.test.js apps/web/dist/apps/web/tests/paint-workspace-browser.test.js` passerade 66 av 66 prov i Edge. Fysisk touch och penna ingick inte.
