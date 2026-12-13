# ADR 0002 · Dokument, historik och synk

2026-12-13 · Godkänt av Robert för fas 0 BESLUTAT är samma motor för spelen, alla 16 grundverktyg, enkelt och avancerat läge, lager, filter, lokal respons, återställning och behörig livevisning. Inget av detta stryks vid minnespress.

## Förslag till första motorprov

Börja med Canvas 2D bakom adapter, 1920×1080 i spel, 1/5/20 lager och 100 ångra som mätmål. Ett lager i RGBA8 kräver 7,91 MiB rådata, tjugo 158,20 MiB. Hundra kompletta kopior av tjugo lager skulle kräva cirka 15,45 GiB. Undvik att skapa alla ytor på förhand. Spara ändrade rutor, glesa lager, journal och periodiska komprimerade kontrollpunkter. Jämför 64 och 256 pixlars rutor. Pröva 32 MiB aktiv historik på mobil och 64 MiB på dator. Vid tryck ska äldre steg kunna läsas tillbaka. Visa tydlig varning vid kvotfel och behåll det aktuella dokumentet. Ingen tyst förlust av steg eller lager.

Alternativ är GPU-rendering och beräkning i worker för filter och stora fyllningar. De ger mer komplex återställning och måste vinna i mätningar. Jämför synlig komposit och export pixel för pixel. Enkelt läge visar alla synliga lager och väljer översta tillåtna, synliga olåsta lager. Skapa ett nytt inom budget när det behövs. Om det saknas plats ska användaren få välja lager. Behåll hela dokumentet vid lägesbyte.

## Format och återhämtning

* Koordinater och tryck i intervallet 0–1, storlek i dokumentpixlar, färg `#RRGGBBAA`, lager nedifrån och upp. Zoom och paneler är lokala. Låst bidrag i stafett är en serverregel som går före dokumentets eget lagerlås, även för filter, historik, ordning, synlighet och rensa.
* Spara utkast lokalt i IndexedDB med nyckel för identitet, rum, session och dokument. Checkpoint var femte sekund och vid viktiga ändringar. Validera version, resursgränser, hash och följden av revisioner före återläsning. Bevara offlinegrenar vid konflikt. Visa vad servern faktiskt kvitterat.
* Lokal inmatning fortsätter oberoende av nätverk. Börja mäta med 10 batcher/s. `PreviewSegment` kan kastas. En hållbar operation har eget ID och ökar revisionen med ett. Samma `strokeId` knyter ihop delar av långa drag till en ångra-enhet, `last` avslutar den. Vid avbrott avslutas gruppen på senast bekräftad del. Ångra/gör om är egna ändringar och får bara avse rätt historikgren.
* SHA-256 av exakt överförda snapshotbytes, hex med gemener. Kontrollera även längd och utökad pixelbudget före avkodning. Verifiera lager och metadata efter avkodning. Spara en versionsbunden motor per session. Om text, fyllning eller filter skiljer sig mellan enheter behöver servern distribuera en verifierad rasterkorrigering. Binärformat och sådana korrigeringar återstår före synk. Klienter får aldrig ladda upp en fristående bild som tävlingsoperation.
* Hämta snapshot med markör, spela upp högre revisioner i ordning. Vid hål görs ny hämtning. Vid byte av ritare stängs föregående prenumeration och gamla svar förkastas med lokalt generationsnummer. Behörighet kontrolleras även efter bytet.

## Prov och nästa mätning

`pnpm build` och `pnpm test:canvas` på Windows, i7-11700F och Edge 159.0.4402.55 utan synligt fönster, 2026-12-13. Varje körning ritade 100 korta streck på fördelade lager, sparade före/efter i 64×64 rutor, ångrade till helt transparent och återställde hela kompositen med exakt bytejämförelse.

| Lager | Historikens rådata | p50 / p95 per streck inkl. två avläsningar, ms | Resultat |
| --- | --- | --- | --- |
| 1 | 3,125 MiB | 0,1 / 0,2 | Godkänt |
| 5 | 3,125 MiB | 0,0 / 0,1 | Godkänt |
| 20 | 3,125 MiB | 0,1 / 1,6 | Godkänt |

Tabellen visar första mätserien. En andra körning gav också godkända pixlar med p95 på 0,1 / 0,1 / 1,4 ms för 1/5/20 lager. 0,0 betyder under klockans upplösning. Tiderna utesluter komposition och bildvisning. Tabellens byteantal omfattar endast historikens pixelbuffertar.

Upprepa på äldre Android och dator med verklig pekinmatning under tre minuter. Mät bildtid p50/p95 mot 16,7 ms, toppminne, fulla fyllningar/filter/text, kvotfel, återspelning och 2/5/12 ritare under nätstörningar enligt [TESTING](../TESTING.md). Behåll målet under 500 ms livefördröjning på bra nät. Begär beslut om avvikelser.

Underlag från MDN om [RGBA](https://developer.mozilla.org/en-US/docs/Web/API/ImageData/data), [avläsning](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/getImageData), [återställning](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/putImageData) och [kvoter](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).
