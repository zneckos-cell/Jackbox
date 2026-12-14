# Roadmap och leveransgrindar

## Lägesbild vid fortsättning · 2026-12-14

* Klar/verifierat: mellanlager-snabbvägen, opak täckningspruning, exakt LUT för verifierat enfärgade fyllningar, radvis omkomposition efter drag och spårning av delfyllning är integrerade på `main`. Efter ändringen passerade `pnpm check` (ritmotor 92/92), `D05_PROFILE=fill` i Edge 159 och webbens Edge-svit 13/13. Diagonal p95 är 11,0 ms och två separata drag 9,2 ms; delfyllning av 38 400 pixlar kostar 1,4 ms och efterföljande preview 10,8 ms. Betrodd samma-färg no-op fyllning går från 35,5 till 0,1 ms.
* Läget: branch `main`, lokala commits ligger före `origin/main`; inget har pushats. D05 är fortfarande öppet. Inga aktiva kodändringar väntar på main.
* Nästa oavslutade steg: mät om 1/8-ytgränsen kan höjas säkert eller behöver delas upp efter antal ändrade pixlar/rader. Exakt 1/8 gav p95 36,4 ms; strax över går till fallback på 234,8 ms. Även fysisk mobil och upprepade prov på annan hårdvara saknas.

**2026-12-13 · Robert godkände fas 0.** [Beslut och avgränsningar](PHASE_0.md). Grupp 1 utgår från bascommitten på main. Prioritera drawing-engine och dess första lokala prov före integration av övriga grenar.

**Fas 1:s lokala leverans är verifierad** på `5d92108`. Den tvåspråkiga basappen har en lokal gästingång och en rityta med penna, pensel, sudd, former, färg, fyllning, text och historik. Journalen återställs från IndexedDB. Den första profilmigrationen passerar i isolerad Postgres, och inloggning, återställning och ihågkomst provas med lokala testdubblar. Verifiering mot full lokal Supabase kvarstår för fas 2.

**Fas 2 pågår.** Lokalt verifierade tillägg omfattar pipett, ångringsbar rensning, zoom/panorering, värdbyte/rumslås/kick och lageroperationer i motorn (skapa, visa/dölja, lås, opacitet, ordning, namnbyte, ångra, spela upp och journalåterställning). Webbpanelen stöder lagerhantering och en lokal Invert-förhandsvisning med Original/avbryt och Tillämpa/ångra i ritprovet. Motorn kan förbereda ett exakt opakt underlag, begränsa mellanlager-preview till berörda rader, hoppa över innehåll som döljs av opak täckning och reducera verifierat enfärgade lager till en pixel-exakt 768-byte LUT. Små och diagonala ändringar samt delfyllning i täta lager använder per-rad intervall för exakt omkomposition. I Edge 159 gav p95 11,0 ms för diagonal, 9,2 ms för två drag och 10,8 ms för preview efter en delfyllning av 38 400 pixlar. Samma-färg no-op fyllning går på 0,1 ms efter optimering. Ändringar över 1/8 av bilden, över 2 048 rader eller från exponerade buffertar går till full fallback; precis vid 1/8 är preview-p95 36,4 ms. D05 är inte klart: tröskelns fallback, annan hårdvara, fysisk mobil och stabilitet över flera enheter återstår. Även bredare filterstöd, filter i spel/studio, två oberoende rumsklienter med serverstödd återanslutning och e-postverifiering i en fullständig lokal testmiljö kvarstår. Se [ändringshistoriken](CHANGELOG.md).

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

## Agentgrupper i ungefärlig ordning
* Grupp 0: arkitektur/samordnare (main), ensam ägare av shared contracts och root-konfig.
* Grupp 1: drawing-engine, web (inkl shared/ui och localization i tidig fas), multiplayer (kan skapa rena state tests/mocks), auth-profiles. Tilldela server/DB-ägare explicit.
* Grupp 2: drawing-ui (kan börja mot mock engine från fas 0, men integration efter motor), game-engine (server state machine), awards (rena scoring fixtures efter schema). Samordning för studio.
* Grupp 3: drawing-sync efter stabila ritoperationer och snapshots. Testagenten kan börja planera tidigare.
* Grupp 4: draw-and-vote och drawing-relay parallellt när API:er stabila, med mocks tills backend finns. Studio separat när editor stabil. Testagent integrerar efter varje merge.
* Grupp 5: integration/QA, prestanda, deployment plan. Ingen agent publicerar spontant.

Så snart en modul behöver ett ännu ej publicerat kontrakt, använd tillfälligt mock/fixture inom egen worktree utan att definiera konkurrerande shared API. Merge först kontrakt/grund, sedan paket i beroenderiktning; bygg/testa efter varje merge. Förslag: en renderer-miniprototyp med mobilpensel och lager/100 undo, mät minne innan stora bibliotek väljs.
