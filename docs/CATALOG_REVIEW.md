# Granskning av motivbanken

## Första passet 2026-12-15

Tre agentgranskningar delade den befintliga katalogen i index 0–169, 170–339 och 340–507. Varje intervall granskades för svensk och engelsk betydelse, idiom och standardmotivens barnvänlighet. En separat genomläsning granskade innehållet i motiv med `adult=false`. Detta är ett första maskinellt granskningspass. En mänsklig helhetsbedömning återstår.

## Ändringar

| Motiv-ID | Åtgärd |
| --- | --- |
| robot-cook, dragon-kite, bread-cloud | Förtydligade naturlig svenska och skillnaden mellan drake och pappersdrake. |
| scene-easy-12, scene-easy-22 | Rättade gitarrsträng och förtydligade isolerad mugg. |
| scene-absurd-20 | Båda språken anger ett par ballonger. |
| scene-fantasy-5, scene-fantasy-26, scene-fantasy-53 | Rättade svensk obestämd form av fe. |
| scene-fantasy-17, scene-fantasy-48 | Tog bort ett extra träd och beskrev lyktorna likadant på båda språken. |
| scene-games-7, scene-games-11, scene-games-43 | Förtydligade regissörens kommando och filmtermer. |
| scene-landscape-16, scene-landscape-38, scene-landscape-40, scene-landscape-50 | Förtydligade skugga, droppstensformationer, skärgård och slocknad eld. |
| scene-invention-26, scene-invention-41 | Förtydligade motionscykel och termosens pip. |
| scene-event-17, scene-event-46 | Byter fiolsträng och beskriver våffelståndet tydligare. |
| scene-adult-5, scene-adult-10 | Förtydligade föräldern och chokladkakan. Vuxenmarkeringarna är kvar. |
| scene-absurd-13, scene-situations-41, scene-situations-47 | Bytte cocktailparaply till pappersparaply och valde lugnare motiv kring badbrygga och fyrverkerier. |

Inga motiv-ID:n eller kategorier ändrades. Avsiktliga vuxenmotiv har kvar sin markering. Granskningen fann inga tydligt olämpliga standardmotiv. Ändringarna av gränsfallen gör sammanhanget mer lättolkat.

## Kvar för mänsklig granskning

* Bedöm alla 508 motiv för målgrupp, kulturell kontext, stereotyper, språkbruk och om båda språken fungerar för barn och ovana spelare.
* Titta särskilt på fantasivapen i exempelvis `scene-fantasy-47`, skrämmande figurer och skildringar av riskfyllda aktiviteter. Välj åldersgräns och sammanhang innan offentlig användning.
* Bedöm de 33 avsiktligt vuxenmarkerade motiven separat. Kontrollera även att framtida ändringar av kategorier och markeringar motsvarar innehållet.
* För protokoll per motiv vid mänsklig granskning med ID, språk, bedömning, ändring och datum. Undvik att markera hela banken som godkänd utifrån automatiska prov.

## Verktyg och prov

Kör `pnpm test:catalog-qa` för strukturfynd och syntetiska prov. `node scripts/catalog-qa/audit.mjs --review` skriver ett granskningsunderlag med en JSON-rad per motiv. Ordlistan prioriterar möjliga ämnen och kan missa olämpligt innehåll. Serverproven kontrollerar även språk, barnläge, vuxenval, unika val och uttömning.
