# Lokalt spelrum med server

Kontoflödets injicerade sessionskontroll rensar tidigare visad identitet innan återverifiering. Vid fel visas ingen tidigare kontobehörighet. Riktade prov finns i `tests/account-flow.test.ts`.

Kontopanelen exponerar `completeVerification(code)` och `completePasswordReset(code, password)`. Koder och lösenord skickas direkt till gatewayn och sparas inte i panelens tillstånd. Den valbara lokala kontosidan använder en same-origin-proxy och serverhanterade kakor. Återgångssidan tar bort koden från adressfältet. Se [serverns lokala kontokonfiguration](../server/README.md).

## Inbjudningar och lobby

I ett spelrum kan deltagaren kopiera länken eller markera den i fältet. Länken fyller i rumskoden på ingångssidan och spelaren väljer själv att gå med. Smeknamnet sparas i webbläsarens lokala lagring efter formulärinskickning och kan glömmas på ingångssidan. Om lagring eller urklipp är spärrat fungerar namn- och kodfälten fortfarande.

Den lokala startaren lyssnar på loopback. Länken fungerar därför på samma dator tills en separat nätverksmiljö har konfigurerats. Lobbyvyn visar aktiva spelare och åskådare separat samt anslutnings- och startstatus.

Efter att den lokala API-servern har migrerats och startats enligt [serverns instruktioner](../server/README.md), kör `pnpm --filter @jackbox/web preview` och öppna /play/sv eller /play/en. Webben använder http://127.0.0.1:3001 som standard. En annan lokal adress kan anges med JACKBOX_API_URL.

Skapa rum i en webbläsarprofil och gå med via koden i en annan profil eller separat webbläsarkontext. Vanliga flikar i samma profil delar gästidentitet. Lobby och spel hämtar status var tredje sekund och uppdateras när vyn ändras. Gästtoken ligger i en AES-256-GCM-krypterad HttpOnly-cookie. Formulär skyddas med en sessionsbunden CSRF-token. Sätt JACKBOX_WEB_SECRET till minst 32 slumpmässiga byte och bevara värdet vid omstart för att behålla gästidentiteten. Utan värdet används en tillfällig processnyckel för lokala prov.

Ritvyn återställer serverjournalen, sparar kompletta operationer och lämnar in den verifierade revisionen. Den delar editor, verktyg och enkelt och avancerat läge med ritprovet. Lager och filter i avancerat läge följer serverns behörigheter. Skyddade lager visas låsta. Ångra och gör om gäller stödda ändringar i aktuell vy. Borttagning, sammanslagning, omordning och låsning avslutar den lokala ångrahistoriken. Vid sparfel stoppas inmatningen tills sidan laddas om. Behöriga åskådare och deltagare i gemensam stafett kan välja en livebild som uppdateras med serverrenderade PNG-bilder. Motivet och den serverstyrda nedräkningen visas i livevyn. Åtkomst från andra datorer återstår.

`pnpm --filter @jackbox/web run check:module` kör gatewayproven med en simulerad API-server. `pnpm --filter @jackbox/web run test:local-play-browser` bygger webben och provar ritning, sparning, omladdning och inlämning i Edge eller Chrome med en simulerad API-server. Provet täcker även livepreview, livebild, skyddade lager, filter och ångra och gör om. PostgreSQL verifieras i serverns separata prov.

# Gästingång, provrum och ritprov

## Privat profilpanel

MountProfilePanel använder en injicerad Profiles-port för smeknamn, språk, ljud och ritläge. Vid fel konto-ID rensas panelens privata fält och användaren kan läsa in profilen igen. Om en profilbild finns krävs ett smeknamn för att bevara bilden. Ingen publik rutt eller databasadapter är ansluten.

Ritprovet och den lokala studion minns valt enkelt eller avancerat läge i webbläsaren. Om lagring saknas används enkelt läge vid start.

## Kontopanel

MountAccountPanel binder en tvåspråkig kontopanel till en injicerad AuthGateway. Panelen hanterar gäst, registrering, inloggning, återställningsbegäran och utloggning. Den tömmer lösenordsfältet efter begäran och visar generiska fel. Kryssrutan för ihågkomst har vägledning för delade datorer. Ingen autentiseringstjänst eller publik kontorutt är ansluten. Verifieringslänkar och riktig e-postleverans återstår.

## Helskärm och tangentbord

Ritytan kan växlas till helskärm med knappen under bilden. Webbläsarens eget helskärmsavslut uppdaterar knappen. Om stöd saknas visas en lokaliserad status. Dokument och historik behålls vid växling. Escape avbryter ett aktivt drag och stänger skrivskyddad förhandsvisning med fokus tillbaka på öppningsknappen.

Håll Ctrl och rulla över ritytan för att zooma kring pekaren. Vanlig scroll och Ctrl utanför ritytan lämnas åt webbläsaren.

Fokusera ritytan och håll mellanslag medan du drar för att panorera. Vyknapparna fungerar också med tangentbord utan drag.

## Lokal ritstudio

Öppna **Ritstudio** på provets startsida eller gå till `/studio/sv` eller `/studio/en`. Studion använder samma editor och ritmotor som ritprovet. Ritning, historik och läge bevaras vid språkbyte. PNG kan laddas ned utan nätverkstjänster.

**Ny ritning** frågar innan den aktuella bilden och historiken ersätts. Avbryt behåller dokumentet. Bekräftelse öppnar en tom ritning med aktuellt språk.

I dialogen kan bredd och höjd anges i hela pixlar. Varje mått får vara 1–4096 och bildytan högst 8 847 360 pixlar enligt dokumentkontraktet. Ogiltiga mått lämnar den befintliga ritningen kvar. PNG får den valda storleken.

När ritningen har ändrats begär webbläsaren bekräftelse vid omladdning eller navigering bort. Bekräftad ny ritning använder studions egen dialog. PNG-export sparar en slutbild och bevarar inte redigerbar historik.

Studions bild finns endast i minnet och försvinner när sidan lämnas eller laddas om. Projektlista, redigerbart projektformat och automatisk återställning återstår. Ritprovets separata IndexedDB-journal påverkas inte.

Fas 1, första lokala provet. Kör från projektroten efter installation enligt rotens README.

```powershell
pnpm build
pnpm --filter @jackbox/drawing-engine build
pnpm --filter @jackbox/web check:module
pnpm --filter @jackbox/web test:browser
pnpm --filter @jackbox/web preview
```

Öppna [det lokala provet](http://127.0.0.1:4173/) och använd koden som visas under fältet. Stoppa med Ctrl+C. Provservern lyssnar på loopback och använder `roomFixture()`, `CommandEnvelope` och `RoomSnapshot` från `@jackbox/types`. Prova att skriva ett upptaget namn, växla språk, gå in och lämna rummet.

`check:module` kör lint, strikt typkontroll, tester för språkparitet, gästflöde, fel och säker textvisning samt bygge. `test:browser` använder befintlig Edge på Windows eller Chrome på övriga system. Provet omfattar delar av R01, L01, L02 och SEC02 vid 320 och 1280 CSS-pixlar. Fysisk pekskärm och skärmläsare återstår.

Sidan är ett isolerat, serverrenderat prov. Varje vy byggs om från testdata. Formuläret behåller namn och språk mellan vyerna, utan beständig lagring eller konto. Inga riktiga medlemskap, spel, Ready/Start eller flerklientflöden är anslutna. Separera testdata från kommande app och koppla in riktiga adaptrar efter samordning. Ramverksval återstår.

## Lokalt ritprov

Välj **Prova att rita** eller öppna [svensk](http://127.0.0.1:4173/draw/sv) eller [engelsk rityta](http://127.0.0.1:4173/draw/en). Välj penna, pensel, suddgummi, rak linje, rektangel, ellips eller fyllning. Ändra färg och bredd. Rita rektanglar och ellipser med eller utan fylld yta. Håll ned Shift för att låsa vinkeln eller få en kvadrat eller cirkel. Fyllning använder färg och tolerans i procent för det sammanhängande området där du trycker. Ångra med Ctrl+Z och gör om med Ctrl+Y eller Ctrl+Shift+Z. Även Cmd stöds. Genvägarna gäller utanför inmatningsfälten. Språkbyte och storleksändring bevarar bilden. Det lokala ritprovet delar ett dokument mellan språk i samma webbläsarprofil och ursprung. Det är fristående från rum, medlemmar och deras identifierare. Teckningen kan ses av nästa person som använder samma profil.

Provet använder `createPenDocument` och `bindPenCanvas` på ett 1920×1080-dokument. `mount` tar emot en återställd motor, startdokument och operationer eller ett nytt tomt dokument. Förhandsvisningen kör byggd JavaScript och serverar utvalda modulvägar via en lokal importkarta. Nya statiska importer från motorn måste få en exakt lokal allowlist-post och ett browserprov som kontrollerar att modulen laddas; filterprovet använder till exempel `uniform-blend.js`. Efter ändringar byggs webben om av `preview` och `test:browser`. Bygg först om motorn när dess källkod ändrats.

Webbläsarprovet kontrollerar även delmoment av D01–D03 och D08 med mus, emulerad touch, pixelavläsning, språkbyte, ångra/gör om och omskalning. Det här är ett avgränsat prov inför den gemensamma editorn.

Vyreglagen zoomar mellan 100 och 400 procent med zoompunkten centrerad. Fyra riktade knappar panorerar bilden i steg; **Återställ vy** går tillbaka till hela dokumentet. Zoom och panorering är endast visning och sparas inte i ritjournalen. Ritmotorns `clientToDocument()`-mappning används även för textplacering och pipett så att de träffar samma dokumentpunkt i alla vyer. Webbprovet kontrollerar pixelplacering efter zoom och panorering i Edge.

## Lager i det lokala ritprovet

Lagerpanelen visar översta lagret först. Välj aktivt lager med radioknapparna och visa eller dölj det med kryssrutan som anger status i text. **Nytt lager** skapar ett tomt transparent lager ovanpå och väljer det. Upp till 10 lager visas; gränsen anges när knappen stängs av. Lagerbyte är lokalt UI-tillstånd. Skapa, visa/dölj, lås/lås upp, opacitet, ordning och namnbyte är ritoperationer och sparas med historiken, så ångra/gör om och omladdning återställer dem.

Låsta lager kan inte väljas eller ändras. Opacitetens synliga procentvärde följer reglaget och en ändring sparas först när reglaget släpps. Omordningsknappar visas uppifrån och ned och flyttar över låsta lager endast när motorn godkänner flytten. Namn sparas via textfält och en separat knapp; ogiltiga värden visas som lokaliserat statusmeddelande. Fokus och verktygsval bevaras vid panelens uppdatering.

Olåsta lager kan dupliceras och tas bort med bekräftelse. Duplicering spärras vid tio lager och det sista lagret kan inte tas bort. Båda åtgärderna kan ångras. Blandningslägen och sammanslagning återstår. Ritverktyg, text och rensa använder det valda olåsta lagret; pipetten provar den synliga kompositionen. Ett dolt aktivt lager anges i statusraden.

## Filterförhandsvisning i det lokala ritprovet

Panelen erbjuder bara invertering på det aktiva, synliga och olåsta lagret. Välj **Förhandsvisa** för att visa aktuell styrka; reglaget uppdaterar bara en aktiv förhandsvisning. **Original** avbryter den tillfälliga förhandsvisningen utan att spara eller skapa historik. **Tillämpa filter** sparar den som en ångringsbar operation som återställs ur journalen. Om ett nytt drag, ett lagerbyte eller en annan ritoperation ändrar bilden tas förhandsvisningen bort.

Detta är en lokal motorprototyp, inte ett prestandalöfte. D05 är fortsatt öppet: rendering kan pausa märkbart, särskilt vid första förhandsvisning, flera lager och halvtransparenta lager. Filterreglagen är inte aktiverade i spel eller en fristående studio.

## Pipett och rensa

Pipetten hämtar färgen från den synliga bilden, inklusive alfa och en aktiv tillfällig filterförhandsvisning, och återgår till föregående verktyg eller till penna efter suddgummi. Välj **Original** före provtagning om du vill läsa den sparade bilden i stället. Ett manuellt färgval blir helt täckande. Färgprov ändrar varken bilden eller historiken.

Rensa gäller det aktiva lagret. Avbryt eller Escape stänger frågan utan ändring. En bekräftad rensning sparas som ett steg och kan ångras även efter omladdning.

## Text

Välj Text, skriv en rad, välj färg och textstorlek och tryck på ritytan vid textens övre vänstra hörn. Språkbyte bevarar inmatningen. Bara placerad text sparas. Varje placering kan ångras separat.

## Lokalt sparande

Efter avslutat drag, form, fyllning, textplacering, ångra eller gör om köas en asynkron sparning med motorns journal i IndexedDB. Vänta tills sparningen bekräftats innan sidan laddas om. Återställningen använder motorns validerade återspelning. Vid skrivfel finns bilden kvar i minnet och nästa ändring ger ett nytt sparförsök. Ett läsfel startar en tom rityta med sparande avstängt för att skydda tidigare data.

Samtidiga flikar kan ge konflikt. Motorn nekar överskrivning av en avvikande historik. Ingen automatisk sammanslagning görs. Lagringskvot och nekad läsning testas med simulerade fel. Verklig kvotbrist, flikkrasch och prestanda med långa historiker återstår.

## PNG-export

**Exportera PNG** laddar ned den aktuella synliga lagerkompositionen som en PNG-fil. Dolda lager följer inte med, medan sparade filter redan ingår i synliga pixlar. Knapp, bekräftelse och felstatus finns på svenska och engelska. Exporten ändrar inte den lokala journalen. Webbprovet kontrollerar nedladdningsnamn, MIME-typ, dimensioner och pixlar i Edge. Redigerbart projektformat, projektlista och öppna/importera projekt ingår inte ännu.

## Lokalt lägesprov

Ritytan öppnas i **Enkelt läge**. Växla till **Avancerat läge** för att visa lager- och filterpanelerna. Växlingen behåller samma rityta och motordokument; pixlar, revision, undo och redo är oförändrade. Webbprovet använder `@jackbox/drawing-ui/mode` och verifierar detta i Edge. Den återanvändbara mode-controllern finns; en fullständig editor-komponent i `modules/drawing-ui` är fortfarande planerad.
