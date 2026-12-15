# ADR 0030 · Lokala journalbaserade snapshots

## Status
FÖRSLAG för lokala prov. Serverprotokoll och driftval återstår.

## Val
Ritmotorns journaladapter använder den befintliga validerade journalen som snapshot. Metadata anger ritnings-ID, revision, längd och SHA-256. Mottagaren laddar i en separat viewer och publicerar den först efter behörighets- och revisionskontroll. Efterföljande operationer spelas upp i ordning.

## Alternativ och konsekvenser
En rasterbild kan ge snabbare visning men bevarar inte lager och redigerbar historik. Ett separat komprimerat lagerformat kan minska återspelningstiden och kräver en egen versionsstrategi. Journalen återanvänder dagens format och begränsas av dess storleks- och operationsgränser. Hashen kontrollerar integritet hos byte, inte avsändarens identitet. Transporten och servern måste fortfarande verifiera behörighet, gränser och auktoritativ revision.

Livepreview, outbox och lagring kräver separata prov innan en nätverkslösning kan godkännas.
