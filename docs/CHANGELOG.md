# Ändringshistorik

## 2026-12-14 | Fas 2 · Ritverktyg, vy och lokal lobby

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
