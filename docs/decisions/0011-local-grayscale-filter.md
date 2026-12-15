# ADR 0011 · Lokal gråskala för ritlagret

**Status: FÖRSLAG för den lokala editorn; server-/multiplayerkapacitet måste förhandlas innan synk.**

## Kontext

Fas 2 kräver fler förutbestämda filter än Invert. Det delade operationsschemat reserverar redan preset `grayscale`, men engine 0.1.0 avvisar det. Ett sådant filter läser RGB gemensamt och kan därför inte uttryckas med den befintliga separata 256-bytes LUT:en per kanal.

## Val för prototypen

* Gråton `Y = round(0.299R + 0.587G + 0.114B)` enligt Rec. 601 på sRGB-bytevärden. För varje kanal beräknas `round(C + intensity * (Y - C))`; alfa bevaras. Intensitet är 0–1 och filterkedjan tillämpas i journalordning.
* Gråskala kan förhandsvisas och committas på ett synligt, olåst rasterlager. Preview är tillfällig, commit journalförs och kan ångras/göras om. Kompositmål och övriga reserverade preset avvisas fortsatt.
* Invert behåller sin befintliga separerbara LUT-väg byte för byte. Kedjor med gråskala använder den exakta RGB-transformen; särskilda optimeringar får användas först efter pixelorakel och mätning.
* `DrawingDocument.engineVersion` blir `0.2.0`. Engine 0.2 kan läsa dokument 0.1 och återspela deras Invert-operationer, men får bara skapa gråskala i dokument 0.2. Ingen payload eller `formatVersion` ändras. `@jackbox/types` bumpas till 0.2.0 och innehåller migrationsregeln.
* Lokal prototyp använder ingen server. Innan synk tillåts måste server och klienter förhandla engineversion/feature-stöd; äldre 0.1-motorer får inte ta emot dokument eller operationer med gråskala.

## Alternativ och följder

* En oberoende kanal-LUT kan inte beräkna luma utan de andra två kanalerna. Canvas-filter undviks eftersom dess avrundning inte är vårt dokumenterade pixelkontrakt.
* RGB-pipelinen kan vara långsammare än Invert och kräver exacta kompositvägar för lager, opacity, preview, export, replay och history. Invert/no-filter-vägar lämnas på sina nuvarande optimeringar.
* `formatVersion=1` består eftersom operationens serialiserade shape inte ändras. Äldre dokument behålls läsbara; nya dokument markeras 0.2.0 så gamla motorer avvisar dem före replay.

## Verifiering

Pinna byteexempel och tie rounding i unitprov, samt preview/cancel/commit/replay/undo/redo/journal och browserpixels. Kör engine-, types- och webkontroller. Mät 1920×1080 i Edge; rapportera utan att hävda mobil- eller 60-FPS-verifiering.
