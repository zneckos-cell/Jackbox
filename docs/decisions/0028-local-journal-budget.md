# ADR 0028 · Varning för journalgräns

**FÖRSLAG** · 2026-12-15

Ritprovet visar en lokaliserad varning när den serialiserade journalen når 75 procent av gränsen på 8 MiB eller 10 000 operationer. Vid gränsen visas en tydligare varning. Byte räknas i UTF-8 utan hash. Sparning och historik behåller befintliga gränser och konfliktskydd.

PNG bevarar slutbilden och innehåller inte redigerbar historik. Journalens storlek är ingen mätning av processens RAM. Separat minnesbudget och målutrustningens prestanda återstår att verifiera.
