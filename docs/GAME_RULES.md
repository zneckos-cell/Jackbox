# Spelregler

## Blind ritstafett · BESLUTAT

Alla aktiva väljer samtidigt ett eget hemligt motiv bland tre slumpade förslag eller skriver ett eget när värden tillåter det. Vid timeout väljer servern ett giltigt motiv. Ingen annan får se motivet före slutpresentationen.

Alla börjar samtidigt på varsin tom rityta med sitt motiv. Varje ritomgång är normalt 180 sekunder. Efter bekräftad inlämning låses bidraget. När alla lämnat in eller tiden gått ut fryser servern senast giltiga sparade versioner och roterar teckningarna samtidigt. En stabil cirkulär ordning bestäms vid start. Med N spelare finns N teckningar och N ritomgångar. Varje spelare bidrar exakt en gång till varje teckning.

Från andra omgången får spelaren enbart sin tilldelade bild och tolkar den fritt. Inga beskrivningar eller gissningar skrivs. Tidigare namn, motiv och framtida tilldelningar visas först vid avslöjandet. Tidigare bidrag ligger som standard låsta. Värden kan tillåta redigering enligt stafettens inställning. Ångra, rensa och sudda följer lagrens behörighet.

Slutpresentationen visar en kedja i taget med ursprungsmotiv, väljare, bidrag i ordning och slutbild. Värden kan pausa, gå framåt, bakåt och visa igen. Därefter finns alla slutbilder i galleriet. Frivilliga reaktioner, slutomröstning och nedladdning följer befintliga regler. Ingen individuell poäng eller omröstning mellan ritomgångarna ingår.

**Beslutat 2026-12-15.** Utebliven teckning ger noll poäng. Utebliven röst skapar ingen röst och ger inga poäng. Endast bekräftade inlämningar fryses vid sluttiden. I öppet läge avslutar värden från omgångsresultatet. Se [ADR 0032](decisions/0032-session-results.md).

## Gemensam plattform
Host väljer spel, inställningar, motivspråk, privat rum. En aktiv spelarlista skiljs från åskådare. Ready → alla Ready → Start → alla bekräftat → atomärt start. Min 2 aktiva som förslag. Auktoritativ server styr fas, deadline, paus, start och vem som får skriva. Host kan lämna vidare eller överlåta kontroll. Frys regelförutsättningar vid start, ändringar till nästa spel (paus/skip/rollhantering är definierade undantag). Alla övergångar måste vara idempotenta och skyddade mot gamla händelser.

# Rita & rösta / Draw & Vote

## En session
1. Lobbyn: host väljer spelregler. Standard antal omgångar = antal aktiva vid start, så alla får välja motiv en gång. Anpassningsbart antal (3, 5, 10, obegränsat som förslag).
2. Välj startspelare slumpmässigt och dokumentera turordning; rotera rättvist.
3. Motivval: tre färdiga unika alternativ (väljs med kategorier/locale/used-id), plus fjärde "Skriv eget motiv". T.ex. Jesus åker skridskor vid Niagarafallet. Max 200 tecken som förslag, trim, textvalidering, rendera som text. Inga HTML/script. Bekräfta. Förslag: en omslumpning av tre alternativ, ingen tidigare vald prompt upprepas i sessionen. Timer 30 s, gärna en engångsförlängning för eget motiv (t.ex. +30 s). Vid uteblivet val väljer servern slumpmässigt ett giltigt färdigt alternativ. Egna motiv som inte följer rumston får host avvisa/ersätta; ingen dold censurlista utlovas. Barnvänligt som standard, vuxenhumor kräver avsiktlig inställning.
4. Alla aktiva ritar samma motiv. Visa motiv och auktoritativ nedräkning, normalt 3 min. Ingen får se andra aktiva bilder. Klar-knapp tidig inlämning, låser bilden efter bekräftelse. Servern går vidare om alla färdiga och inställning på, annars vid deadline; host kan pausa/avsluta tidigt. Autospara final från senast giltiga och mottagna revision/snapshot (best-effort för offline). Bara en final per deltagare/runda.
5. Efter bekräftat motivval öppnas ritverktyget automatiskt för alla tilldelade ritare. Bilder visas sedan i serverns blandade ordning, en i taget med motivet synligt och konstnären anonym. Dölj metadata och förutsägbara filvägar som avslöjar konstnär. Författarens egen röst spärras på servern. Röst 1–10 och reaktioner finns i samma moment. Momentet räknar ner från 10 sekunder och går vidare vid noll eller så snart alla röstberättigade aktiva har röstat och reagerat. Åskådare blockerar inte. Om inga reaktioner är aktiverade räcker rösterna.
6. Efter sista bilden visas omgångsresultatet med konstnärer och betyg i 15 sekunder. Aktiva kan klicka Redo för att gå vidare tidigare. När alla aktiva är redo går spelet vidare automatiskt. Värden behöver inte klicka vidare.
7. Därefter får nästa väljare välja motiv eller så avslutas sessionen enligt rundantalet.
8. Efter sessionen: totalvinnare, prisutdelning en utmärkelse i taget (host Nästa), galleri. Möjlighet spela igen eller byt spel med samma rum.

## Betyg och utmärkelser
Poängen är summan av omgångarnas exakta snitt, med noll för uteblivna bilder och bilder utan giltiga röster. Visningen avrundas. Fem omgångar ger max 50 poäng. Vid lika exakt resultat delas placeringen. Visa antal röster och markera bilder utan giltig röst som ej bedömda.
Om någon ansluter sent eller återgår som ritare vid nästa omgång: får delta, men markera nytillkommen som separat/gäst i totalrankning eller enbart omgångsresultat som förslag; besluta i fas 0. Rotation och antal rundor måste vara invarianta eller explicit justeras av host med tydlig förklaring. Återanslutning med samma låsta plats är inte ny spelare.
Vid lika reaktionsantal kan flera bilder dela pris. Samma bild kan vinna flera priser. Kategorier med noll reaktioner hoppas över. Reaktioner påverkar inte tävlingspoäng.

| Reaktion | Bildpris |
| --- | --- |
| ❤️ | Mest älskade |
| 🎨 / pensel | Mest konstnärliga |
| 😂 | Kvällens skratt |
| 👍 | Publikfavoriten |
| 👎 | Minst uppskattade (host kan inaktivera, särskilt med barn) |
| 🤯 | Mest oväntade |
| 💩 | Kvällens katastrof (host kan inaktivera) |
| 🧠 | Mest kreativa |
| ⭐ (beräknad, ej extra röst) | Kvällens mästerverk, högsta genomsnitt |

Reaktioner: flera olika tillåtna, max 1 av varje typ per bild/person, ändringsbara under röstningen fram till nästa bild, inga egna. Åskådare valfria enligt settings. Servern räknar distinkta personer och fryser vid fasbyte. Personliga föreslagna priser över sessionen: Konstnären (penslar), Komikern (skratt), Folkets favorit (hjärtan), Kaosmakaren (katastrof), Den kreativa (hjärna), Allroundtalangen (bredd i typer; besluta exakt tie-break). Visa antal och delad vinst.
Galleri med alla finalbilder (5 × 5 = 25 vid fem fulldeltagande spelare), sortera/filter betyg, reaktion, skapare, motiv, visa enskilda, PNG och ZIP av sessionen. Spara bara åtkomstskyddad data; innehåll i privata rum delas inte offentligt. Sessionens vinnare visas tillsammans med kategorivinnarnas teckningar, konstnär och reaktionsantal.

## Motivdatabas
Mål 500+ egna tvåspråkiga motiv som ej upprepas under ett spel. Kategorier: enkla, absurda, situationer, fantasy, spel/film (allmänna, egna formuleringar), barnvänligt, separat vuxenhumor, egna. Host kan kombinera kategorier. Exempeldata i prompts-seed.example.json (inte komplett databas). Om en vald kategori har för få motiv kvar, informera host/byta kategorier eller ge eget val, ingen oavsiktlig loop.

# Ritstafetten / Drawing Relay (två lägen BESLUTAT)
Kärna: 30 sekunder skriv en instruktion, sedan rita vidare på en tidigare bild, tills alla deltagit med både instruktion och ritning. Förvara varje instruktion, bild före/efter, author, stegindex och revision. Förslag 180 s ritning, host väljer 60/120/180/300; beskrivning 15/30/60. Max tecken som förslag 200. Första steg startar tomt. Lås finalen för varje steg, överlämna versionerat ritdokument och behörighet. Tidigare lager låsta som default, redigerbara om host väljer. Skapa eget lager/lagergrupp per ritare så bidrag kan spåras; kontrollera lås serverstyrt. Låsta lager får ej döljas/raderas/flyttas eller ändras med filter när regeln förbjuder. Se DRAWING_ENGINE.
Instruktionsfrihet som förslag: Lägg till (endast ny yta enligt begränsningar), Förändra (ändra bildens innehåll), Kaos (fri tolkning/redigering). Undvik motstridiga inställningar; host ser vilka kombinationer fungerar. Ingen individuell vinnare som standard.

## A. Gemensam stafett
Alla arbetar på en gemensam teckning, turvis. Föreslagen konkret turordning: stabil ring [Robert, Jocke, Maria, Andreas, Sandra]; steg i (0-baserat): person i beskriver, person (i+1) mod N ritar. Efter hela varvet har varje person beskrivit och ritat exakt en gång. Vid varje steg kan beskrivaren se den färdiga förra bilden och föreslå ett nytt tillägg; näste ritare får text och förra dokumentet. Övriga tittar på gemensam bild live men saknar skrivbehörighet. En enda slutbild.
Exempel: Katt på stol → kungakrona → stol som flyger genom rymden → arg utomjording jagar katten → katten försvarar sig med en ost. Visa hela absurda utvecklingen efteråt.
Vid utebliven beskrivning: föreslagen slumpad säker tilläggsinstruktion eller skip med markerat steg. Vid utebliven ritning: behåll senast giltiga dokument (eventuellt oförändrat), märkt. Host kan pausa, hoppa över eller omfördela om möjligt. Ingen historik skrivs över.

## B. Parallell stafett
Alla har en kedja som samtidigt vandrar genom gruppen. Föreslagen deterministisk ringalgoritm (fas 0 granskar):
* N aktiva, N kedjor C0..C(N−1), N steg s=0..N−1. Varje steg har en gemensam beskrivningsfas och en gemensam ritfas. Kedja Cj:s beskrivare = person (j+s) mod N; ritare = person (j+s+1) mod N.
* Alla skriver samtidigt en instruktion för sin tilldelade kedja, med tillgång till föregående bild i just den kedjan. När tiden går ut låses instruktionerna, alla ritar samtidigt på sin tilldelade kedja, får den kopplade texten och bildens föregående dokument. Alla får exakt en tilldelning per fas; ingen beskriver åt sig själv. Nästa steg flyttas kedjorna. Tidigare lager följer reglerna.
* Testa N=2,3,5,12; varje spelare har beskrivit/ritat en gång per kedja efter N steg. Det ger N slutbilder och N steg per kedja. Rekommenderat för större grupp; båda lägena tillgängliga även i liten grupp.
* Aktiv spelare får inte se andra kedjor än sin tilldelade; åskådare kan välja aktuell ritare/kedja efter behörighet. Ändring av deltagare under stafetten ska inte remappa hela ringen mitt i fas. FÖRSLAG: reservera plats och använd skip/överlämning vid deadline, anslutningar mitt i stafetten blir åskådare till nästa session om inte Robert godkänner en robust alternativ policy.
* Vid N=5: ungefär 17 min 30 s aktiv speltid för båda lägena med 30+180 s/steg; gemensam producerar 1 bild, parallell 5. Pauser, presentation tillkommer. Alla deltar oftare i parallellt läge.

## Avslut av stafetten
Visa alla kedjor/steg stort: före, instruktion med beskrivare, efter med ritare, reaktioner. Frivilliga reaktioner och utmärkelser för bilder (positivt standardfokus). I parallellt läge frivillig omröstning om bästa slutbild; alla har bidragit till alla kedjor, så självröstningsregeln behöver särskild policy (förslag: en favorit per person över alla kedjor, ingen individuell poäng). Exportera slutbilder och föreslagen animerad GIF av steg (inkl. text/namn endast om önskat). Galleri, ladda ner med privata behörigheter. Återanvänd sessionsgalleri/komponenter men inte Rita & röstas poängregler.
