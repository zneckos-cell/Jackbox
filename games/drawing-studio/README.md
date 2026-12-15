# Ritstudio

Den lokala värden skapar ett dokument i minnet med valfri giltig storlek och ett vitt lager. `createStudioDocument({ width, height, layerName })` validerar storleken och det lokala lagernamnet med det gemensamma dokumentkontraktet och ger motorn samt `exportPNG()`. Anroparen tillhandahåller ett lokaliserat lagernamn. PNG kräver en tillgänglig Canvas-miljö.

`bindStudioEditor` kopplar ett canvas-element och värdens reglage till samma motor genom `bindEditorSession`. Anroparen äger dokumentets livslängd och anropar sessionens `destroy()` när vyn stängs.

Värden använder ingen server eller speltimer.

## Projektformat och lokal lagring

`encodeStudioProject(initial, operations)` skapar en versionsmärkt projektfil med verifierad journal. `restoreStudioProject(bytes)` återställer dokument, motor och operationer. Ofullständiga streck och skadade filer avvisas.

`createStudioProjectStore()` ger `list()`, `save({ name, initial, operations, expectedVersion })`, `load(id)` och `remove(id, expectedVersion)`. Ange null vid första sparandet och senast lästa version vid ändring. En konflikt ger `revisionConflict`. Metadata och fil skrivs atomärt i IndexedDB. Lagringsfel måste visas av värden. Se [ADR 0029](../../docs/decisions/0029-local-studio-projects.md).

Kör `pnpm --filter @jackbox/drawing-studio run check:module` efter att beroenden och deras byggen har installerats.
