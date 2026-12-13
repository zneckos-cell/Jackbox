# Gästingång, provrum och ritprov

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

Välj **Prova att rita** eller öppna [svensk](http://127.0.0.1:4173/draw/sv) eller [engelsk rityta](http://127.0.0.1:4173/draw/en). Ändra färg och bredd på pennan. Ångra med Ctrl+Z och gör om med Ctrl+Y eller Ctrl+Shift+Z. Även Cmd stöds. Genvägarna gäller utanför inmatningsfälten. Språkbyte och storleksändring bevarar bilden. Om du lämnar sidan eller laddar om försvinner den. Journal och återställning är separata steg.

Provet använder `createPenDocument` och `bindPenCanvas` på ett 1920×1080-dokument. `mount` tar emot en motor och räknare för ångra/gör om. Förhandsvisningen kör byggd JavaScript och serverar utvalda modulvägar via en lokal importkarta. Efter ändringar byggs webben om av `preview` och `test:browser`. Bygg först om motorn när dess källkod ändrats.

Webbläsarprovet kontrollerar även delmoment av D01–D03 med mus, emulerad touch, pixelavläsning, språkbyte, ångra/gör om och omskalning. Det här är ett avgränsat prov inför den gemensamma editorn.
