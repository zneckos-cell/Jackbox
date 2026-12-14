# Text i ritformat 1

En text läggs till med applyOperation och befintligt text-kontrakt. Redigering och placering före bekräftelse hör till anropande gränssnitt. Hela raden ger en historikpost. En normaliserad punkt anger teckenrutans övre vänstra hörn i dokumentet. Texten klipps utanför dokumentet och radbryts inte.

Standardfonten är en egen 5×10-pixelmatris. En teckenruta är sizePx hög. Bredden är hälften av höjden och steget till nästa tecken är 60 procent av höjden. Båda avrundas till närmaste heltal och minst en pixel. Rekommenderad höjd är 10 dokumentpixlar eller större, gärna multiplar av 10. Vid mindre storlekar kan tunna streck falla bort.

Motorn normaliserar till NFC vid rendering. Den har egna former för utskrivbara ASCII-tecken, svenska ÅÄÖåäö och några extra accenter och skiljetecken. Textschemat begränsar vilka tecken som får matas in. Utanför repertoaren visas en ram per okänd kodpunkt. Inga systemfonter eller nedladdningar krävs. Ändringar i dessa bitmönster påverkar återspelningen och behöver versionssamordnas.

Kör pnpm --filter @jackbox/drawing-engine run check:module efter rotens bygge. Pixelproven kontrollerar bland annat svenska tecken, klippning, halvgenomskinlighet, ångra/gör om och återställning från journal.
