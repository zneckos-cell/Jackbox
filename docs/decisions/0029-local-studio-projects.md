# ADR 0029 · Lokala studioprojekt

## Status
FÖRSLAG för lokal prototyp. Ingen serverlagring eller publicering ingår.

## Val
En projektfil innehåller versionsheadern JBSP0001, dokumentets UUID och den befintliga ritjournalen med SHA-256. Journalens validering och återspelning återställer lager, operationer och historik. Ofullständiga drag avvisas vid export. Formatet använder journalens gräns på 8 MiB och 10 000 operationer.

Studions IndexedDB lagrar metadata och projektfil i samma transaktion. Varje skrivning och borttagning jämför förväntad version med den lagrade. Fel ska visas för användaren och den lokala ritningen behållas.

## Alternativ och konsekvenser
Enbart PNG bevarar inte lager eller historik. Ett separat rasterformat skulle kräva ytterligare versions- och återspelningsregler. Journalformatet återanvänder befintlig validering men återspelning och helfilsskrivning kan bli kostsamma för stora projekt. SHA-256 upptäcker skadade byte och ger ingen äkthetsgaranti. Webbläsarens lagring kan rensas eller nekas av kvotregler. En nedladdad fil kan användas som separat säkerhetskopia.

IndexedDB-transaktioner hålls inom aktiva begärandehändelser enligt [MDN:s beskrivning](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction).
