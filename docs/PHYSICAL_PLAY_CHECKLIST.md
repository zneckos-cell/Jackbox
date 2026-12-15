# Checklista för fysiskt spelprov

Använd vid nästa tillfälle med skrivbord och penna eller flera tillgängliga enheter. Provet har inte genomförts genom att checklistan skapats. Mobilprov och extern drift ingår inte.

## Förbered

- [ ] Anteckna datum, testare, commit, operativsystem, webbläsarversion, skärm och eventuell pennmodell.
- [ ] Starta lokal miljö enligt [lokalguiden](../apps/server/LOCAL_SETUP.md). Använd separata webbläsarprofiler för gäster. Stäng startaren med Ctrl+C efteråt.
- [ ] För flera fysiska enheter krävs en redan tillåten och nåbar lokal anslutning. Standardstartaren lyssnar på loopback. Om anslutning saknas, markera provet som blockerat. Ändra ingen brandvägg och publicera ingen tjänst.
- [ ] Läs [testloggen](TESTING.md). Använd testdata och anteckna inga lösenord, token eller privata rumskoder i rapporten.

## Skrivbord och penna

- [ ] Rita långsamma och snabba linjer, använd sudd och byt lager. Prova tryck om pennan och webbläsaren stöder det. Kontrollera att streck följer pekaren och att inga oavsiktliga märken uppstår.
- [ ] Prova 1, 5 och 10 lager i studion. Anteckna upplevd fördröjning, hack och eventuella bildrutor per sekund om ett mätverktyg finns. Ange hur värdet mättes och skilj upplevelse från mätning.
- [ ] Ångra och spela om ändringar, stäng och öppna studion igen och återöppna ett sparat testprojekt. Kontrollera att bilden och lagren motsvarar förväntat läge.
- [ ] Navigera med tangentbord, kontrollera synligt fokus och prova reducerad rörelse. Kontrollera frivilligt ljud med ljudet på och av. Notera eventuella problem med skärmläsare separat.

## Lokalt spel

- [ ] Skapa ett privat rum med två spelare. Kontrollera namn, redo och separat startbekräftelse. Kontrollera att båda ser samma fas.
- [ ] Spela Rita & rösta genom ritning, röstning, resultat och galleri. Prova Ritstafett i gemensamt och parallellt läge om tid finns. Kontrollera att aktiva spelare inte ser andras pågående bilder.
- [ ] Om en åskådare finns, välj ritare och kontrollera att livebilden uppdateras. Ladda om en spelares flik och kontrollera återanslutning, tidigare identitet och aktuell fas.
- [ ] Vid en tillåten anslutning mellan enheter, anteckna antal klienter, anslutningstyp, tid till synlig liveändring och återhämtning efter ett kort klientavbrott. Kontrollera slutbild och resultat på båda enheterna. Markera saknade förutsättningar som ej provat.

## Rapportera

För varje steg ange godkänt, underkänt, ej provat eller blockerat. Vid fel ange steg, förväntat och faktiskt resultat, reproduktionssteg, miljö samt tid och eventuell skärmbild utan privata uppgifter. Notera antal försök, uppmätta tider och mätmetod. Avsluta lokala sessioner och spara rapporten tillsammans med testloggen.
