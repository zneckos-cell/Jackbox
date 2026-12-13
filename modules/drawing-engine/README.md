# Ritmotor · första pennsteget

Anropa `createPenDocument(initial)` från `@jackbox/drawing-engine` med ett giltigt `DrawingDocument` på revision noll, ett synligt normalt lager med full opacitet och utan filter. Ange lager-ID och namn i dokumentet så att återspelaren får samma utgångspunkt. Ett ogiltigt startdokument kastar fel före allokering.

Gränssnittet är en delmängd av `DrawingEngine`. Välj penna med `setTool`, skicka normaliserade pekpunkter med `input` och visa med `render` på en lika stor Canvas 2D-yta. Pixelbufferten uppdateras även under pågående drag. En pekare åt gången. Avbrott återställer senaste färdiga bild. Tryck sparas men pennans bredd är fast.

`onCommittedOperation` lämnar en journal till anroparen. Vid uppsläpp delas drag över 512 punkter i delar med gemensamt strokeId. Ångra och gör om pekar på första delens opId. Nytt drag efter ångra bryter grenen. `replay` tar emot ordnade kvitterade operationer utan återsändning. Alla delar krävs för att avsluta draget.

Kör `pnpm build` i roten och sedan `pnpm --filter @jackbox/drawing-engine run check:module`. D01/D03/D04/S02 täcks delvis av byteprov med simulerat Canvas-mål, inklusive 100 ångra/gör om. Inga nya beroenden.

Kärnan beräknar skarpa pennpixlar i dokumentstorlek på CPU och skriver via Canvas 2D. Den behåller punkthistorik i minnet och spelar om vid ångra/gör om. Begränsningar är lång historik, helbildskopia vid render och osparat pågående drag. Nästa steg är verkligt pekprov med mätning, ändrade rutor, lokal journal, kontrollpunkter, hantering av avbruten överföring och fler verktyg enligt [ritplanen](../../docs/DRAWING_ENGINE.md).
