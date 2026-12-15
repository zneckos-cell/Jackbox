# Ritstudio

Den lokala värden skapar ett dokument i minnet med valfri giltig storlek och ett vitt lager. `createStudioDocument({ width, height, layerName })` validerar storleken och det lokala lagernamnet med det gemensamma dokumentkontraktet och ger motorn samt `exportPNG()`. Anroparen tillhandahåller ett lokaliserat lagernamn. PNG kräver en tillgänglig Canvas-miljö.

`bindStudioEditor` kopplar ett canvas-element och värdens reglage till samma motor genom `bindEditorSession`. Anroparen äger dokumentets livslängd och anropar sessionens `destroy()` när vyn stängs.

Projektlista, beständig lagring och öppning av redigerbara projekt återstår. Värden använder ingen server eller speltimer.

Kör `pnpm --filter @jackbox/drawing-studio run check:module` efter att beroenden och deras byggen har installerats.
