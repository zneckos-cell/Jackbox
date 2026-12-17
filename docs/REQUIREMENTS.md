# Produktspecifikation

## Riktning och status

BESLUTAT: En webbplattform för ett kompisgäng som redan sitter på Discord. Ingen egen röstchatt krävs. Egna, separata spelmoduler. Rita & rösta är det första spelkonceptet. Ritstafetten har två lägen, gemensam och parallell. Ritmotorn är den viktigaste delen. Quiz och tankeövningar ska kunna tillkomma utan omskrivning av plattformen. Använd ett eget gränssnitt och egna tillgångar.

BESLUTAT: ett traditionellt hostsystem. Den som är spelledare bestämmer regler, pauser, administrativa beslut och fortsatt spel. Övriga ska slippa rösta om inställningar. Separat dubbel startbekräftelse bland aktiva spelare kvarstår. Funktionalitet för barn, mobilspelare och spelare med låg koncentration ska vara lättillgänglig.

## Rum och lobby

* Skapa ett privat rum, gå med via rumskod eller direktlänk som kan delas på Discord. FÖRSLAG: sex lättskrivna tecken, slumpade med tillräcklig entropi och serverkontroll av kollision. Rumskoden är inte enda autentiseringsmekanismen.
* Välj nickname; inga dubbletter inom rum. Kom ihåg nickname lokalt, med möjlighet att byta. Visa anslutna deltagare och status med namn, grön lampa och text (inte bara färg).
* Två steg: Ready markerar beredskap, Start är separat bekräftelse. Visa båda per aktiv spelare. Start aktiveras när alla aktiva är Ready, och spelet börjar när samtliga behöriga aktiva spelare har bekräftat. Minst 2 aktiva. Host väljer regler och tar hand om administration men kan inte oavsiktligt starta ett vanligt spel ensam. Om aktiv uppställning/regler ändras återställs startbekräftelser; servern låser uppställning och regler atomärt vid start. FÖRSLAG att host får kunna flytta inaktiva till åskådare.
* Åskådare behöver inte Ready eller Start och blockerar aldrig spelet. Åskådare kan ha nickname, följa alla faser och växla till spelare mellan omgångar, enligt hostens inställningar. Nya anslutningar mitt i ett spel blir normalt åskådare. Se GAME_RULES för poäng/rättvisa vid rollbyte.
* Host kan ändra spelval/regler i lobby, pausa, återuppta, hoppa över frånvarande, gå vidare efter avslöjande och prisutdelning, låsa rum, avlägsna deltagare, flytta deltagare till åskådare, överföra hostrollen. Om host lämnar överförs rollen automatiskt efter en återanslutningsfrist (t.ex. 30 s) till stabilt vald deltagare. Definiera om inga aktiva finns. Alla administrativa händelser valideras av servern.
* Återanslutning efter omladdning och tillfälligt nätavbrott, utan dubbla deltagarposter. Återställ aktiv fas, tillåtet ritdokument och tidigare giltiga poäng. Pausad/offline status tydligt synlig.
* Spela igen och byt spel med bibehållet rum och deltagare. Ny session med nya runddata.

## Ritning
BESLUTAT: samtliga 16 grundverktyg (se DRAWING_ENGINE). En gemensam ritmotor med enkelt och avancerat läge, lager och filter. Tre stödsystem från början: responsiv lokal ritning, automatisk lagring/återställning, synkronisering av ritoperationer. Liveåskådare kan välja spelare och se linjer, sudd, lager och filter medan de ändras, utan video. Aktiva spelare får inte se andras pågående bilder. Ritstafetten använder behöriga övertagna canvasbilder. Föreslagen fristående ritstudio återanvänder motorn, utan timer.
Ingen import av externa bilder eller urklippsbilder i tävlingsläge. Tillåt endast kopia av delar av den egna teckningen där reglerna medger det.

## Spel
* **BESLUTAT:** Blind ritstafett är ett eget valbart läge under Ritstafetten. Alla väljer individuella hemliga motiv samtidigt och bidrar under N samtidiga ritomgångar till samtliga N teckningar. Se [spelregler](GAME_RULES.md#blind-ritstafett--beslutat).
* Rita & rösta: alla ritar samma motiv i 3 minuter som standard. En spelare i taget väljer ett av tre slumpade motiv eller ett fjärde eget fritextmotiv. Rotera så alla får välja. Vid timerstopp sparas bilden automatiskt. Visa bilder en och en, stort, anonymt före röstning; 1 till 10; avslöja genomsnitt och konstnär efteråt. Ingen egen röst/reaktion. Host styr nästa bild, inga påtvingade framsteg under skrattpausen. Totalresultat, reaktioner och kategoripriser, personliga utmärkelser som förslag, sessionens galleri. Se GAME_RULES.
* Ritstafetten: beskriva i 30 s som standard, därefter rita vidare på föregående bild. Båda spellägena ska finnas. Bevara alla steg, instruktioner och deltagare. Se GAME_RULES.

## Konton och integritet
BESLUTAT: frivilliga permanenta profiler från första användbara versionen. Gäster har samma spelfunktioner och får även skapa rum, vara host och använda avancerat ritläge. E-post + lösenord, verifiering och återställningslänk via etablerad autentisering. Kryssruta "Kom ihåg mig på den här datorn" (säker session, inte sparat lösenord). Utan kryss används i första hand session som inte avsiktligt kvarstår mellan webbläsarstängningar; tydlig information om delad dator och korrekt utloggning. Sessioner kan löpa ut, återkallas eller försvinna vid rensad lagring.
* Profiler privata som standard, e-post visas aldrig för medspelare. Valfritt nickname/profilbild, personliga inställningar, språk, ritläge, ljud. Ändra e-post/lösenord, återställning, logga ut, möjlighet till utloggning från andra enheter där autentiseringstjänsten stödjer det. Planera dataexport och kontoradering med definierad retention.
* FÖRSLAG: säkert länka befintlig gästsession till konto med bevis på att gästen ägs av användaren; bevara spelhistorik/teckningar. Ingen möjlighet att ta över andras gästdata. Avancerade statistikvyer, historiskt galleri och Hall of Fame efter att grundspelet fungerar. Förbered schema från dag ett.
* Eftersom barn kan delta: samla minsta möjliga data, privata rum, barnvänliga motiv som standard, skapa inga offentliga profiler/gallerier utan uttryckligt val. Innan offentlig lansering krävs granskning av integritet, barnkonton och tillämpliga regler. Inget påstående om uppfylld lagstiftning i startfasen.

## Språk
BESLUTAT svenska + engelska från början. Individuell UI-locale, host väljer motivspråk. Egna motiv visas som skrivna; inga automatiska översättningar. Färdiga motiv har stabila ID och båda översättningar. Locale, datum, siffror och pluralformer. Lokala preferenser för gäster, synk för konton. Inga inbakade texter i spelmotor och ritmotor.

## Föreslagna initiala standardvärden
| Inställning | Default |
| --- | --- |
| Aktiva spelare | 2 till 12 (testa gräns) |
| Åskådare | tillåt, separat tak beslutas |
| Motivförslag | 3 färdiga + eget (fjärde) |
| Motivval | 30 s, förslag om extra tid för eget |
| Rittid | 180 s, justerbart 60/120/180/300 |
| Omgångar | en per aktiv spelare vid spelstart, val 3/5/10 eller öppet |
| Rösttid | obegränsad; host kan gå vidare |
| Anonym bildvisning | på |
| Reaktioner | på |
| Åskådarröstning | på, frivillig och blockerar aldrig |
| Tidigt avslut | om alla lämnat in, host kan välja |
| Barnvänlig kategori | på som standard; separat vuxenhumor avstängd |
| Egna motiv | tillåtna som fjärde alternativ; hostinställning |
| Motivdatabas | sikta på minst 500 unika tvåspråkiga motiv före full release |
| Tillgänglighet | mobil, surfplatta, dator, tangentbord, mus, pekskärm, ritplatta |

## Icke-funktionella krav
* Hög respons och stabilitet på rityta, se DRAWING_ENGINE. Lokal ritning får aldrig blockeras av nätverk.
* Serverauktoritativ tid, fas, röst, reaktion, resultat och behörighet. Ingen poängmanipulation eller korsrumsåtkomst. Återhämtning och idempotens.
* Stora tydliga knappar, diskreta ljud (individuellt av/på), eget visuellt uttryck, enkel navigation och ingång utan registrering.
* Användarvänliga fel och status i båda språk. Offline dåligt nät: spara och återanslut, inte falskt påstå att servern mottagit bild.
* Verifiera bygg- och testkedja, plattformsstöd och hostingkostnad innan publicering.
