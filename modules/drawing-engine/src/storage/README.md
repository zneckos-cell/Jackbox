# Lokal ritjournal, version 1

`createJournalSnapshot` skapar metadata och verifierbara bytes från ett ursprungsdokument och dess operationer. `createJournalViewer` laddar en isolerad journalviewer med render och replay. Adaptern stöder ännu inte livepreview eller viewport. Se [ADR 0030](../../../../docs/decisions/0030-local-journal-snapshots.md).

Anroparen samlar händelser från onCommittedOperation i ordning. Behåll ursprungsdokumentet på revision noll och hela listan, även ångra och gör om. Anropa savePenJournal(scope, initial, operations) vid varje avslutat drag och historikändring utanför pekarens kritiska väg. Scope är en stabil opak lokal nyckel för ägare, rum och session. Lagra inga inloggningsuppgifter i den. Dokument-ID ingår separat.

En IndexedDB-transaktion jämför hela det sparade prefixet inklusive ursprungsdokument och skriver sedan journalen. Äldre eller avvikande historik ger revisionConflict. Vänta på lyckad transaktion innan sparat indikeras. Vid fel inklusive utrymmesbrist ska anroparen behålla det lokala dokumentet och visa risken. Skriv inte över en annan gren. Inga nätverksanrop görs.

Före skrivning verifieras den befintliga postens hash. Hela posten jämförs på nytt i skrivtransaktionen för att upptäcka samtidiga ändringar. En korrupt post lämnas orörd.

savePenJournal returnerar revision och discarded. Det senare är antalet bortvalda operationer i ett ännu ej avslutat sista drag. Behåll dem i minnet tills sista delen finns. Felaktig ordning, verktygsbyte under drag och trasiga historikreferenser avvisas helt. loadPenJournal(scope, drawingId) ger null om data saknas, annars initial, operations, discarded och en återspelad engine. Fortsätt från återställd lista och registrera ny lyssnare.

encodePenJournal(initial, operations) paketerar det kompletta prefixet. restorePenJournal(bytes, drawingId) validerar och återskapar. Formatet utgörs av 32 byte SHA-256 följt av högst 8 388 608 byte UTF-8-JSON med version, ursprungsdokument och högst 10 000 operationer. Detta är ett provtak utöver webbläsarens kvot. Hash kontrollerar oavsiktliga ändringar. Trasiga bytes eller okänd version ger fel. Hela journalen kodas om vid sparning. Komprimerade kontrollpunkter, automatisk schemaläggning, gallring och prestandaprov med långa historiker återstår. Återspelning kräver att aktuell motor stöder respektive verktyg.

Kör från projektroten efter pnpm build

    pnpm --filter @jackbox/drawing-engine run check:module
    pnpm --filter @jackbox/drawing-engine run test:journal

D08 har delprov för skadad journal, versionsfel, historik, delat drag, omladdning i Edge 159.0.4402.55, isolerad nyckel och konflikt vid både äldre och avvikande högre revision. Fysisk kvotbrist och processkrasch återstår.
