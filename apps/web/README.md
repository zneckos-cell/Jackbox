# Gästingång och provrum

Fas 1, första lokala provet. Kör från projektroten efter installation enligt rotens README.

```powershell
pnpm build
pnpm --filter @jackbox/web check:module
pnpm --filter @jackbox/web test:browser
pnpm --filter @jackbox/web preview
```

Öppna [det lokala provet](http://127.0.0.1:4173/) och använd koden som visas under fältet. Stoppa med Ctrl+C. Provservern lyssnar på loopback och använder `roomFixture()`, `CommandEnvelope` och `RoomSnapshot` från `@jackbox/types`. Prova att skriva ett upptaget namn, växla språk, gå in och lämna rummet.

`check:module` kör lint, strikt typkontroll, tester för språkparitet, gästflöde, fel och säker textvisning samt bygge. `test:browser` använder befintlig Edge på Windows eller Chrome på övriga system. Provet omfattar delar av R01, L01, L02 och SEC02 vid 320 och 1280 CSS-pixlar. Fysisk pekskärm och skärmläsare återstår.

Sidan är ett isolerat, serverrenderat prov. Varje vy byggs om från testdata. Formuläret behåller namn och språk mellan vyerna, utan beständig lagring eller konto. Inga riktiga medlemskap, spel, Ready/Start eller flerklientflöden är anslutna. Separera testdata från kommande app och koppla in riktiga adaptrar efter samordning. Ramverksval återstår.
