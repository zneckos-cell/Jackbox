# ADR 0004 · Deltagande, resultat och stafett

2026-12-13 · Godkänt av Robert för fas 0 utifrån [GAME_RULES](../GAME_RULES.md). Båda stafettlägena, separat värd, Ready och Start, 3+1 motiv, anonym bedömning, betyg 1–10, reaktioner efter avslöjande och priser är BESLUTADE.

## Rita & rösta

* Lås startlista och valrotation vid start. Rollbyte till åskådare stoppar skrivning. Återgång är möjlig vid nästa runda om värden tillåter det. Återanslutning med samma plats behåller resultaten. En ny deltagare får spela och se rundresultat. Valordningen ligger fast. Vid frånvarande väljare tar servern ett giltigt motiv.
* Summan av exakta rundsnitt avgör totalen för startspelare med giltig bild och minst en röst i varje tävlingsrunda. Vid öppen längd räknas avslutade rundor. Ofullständig serie eller sen start redovisas separat. Ingen röst ger obedömd bild. Behåll summor och antal, jämför med exakt bråkräkning, runda först i presentationen. Delad placering vid lika resultat, stabil ID-ordning för visningen. Alternativet snitt över de rundor man spelat gynnar korta serier.
* En bekräftad röst per bild och person. Inga egna röster eller reaktioner. Aktiva behöriga röster eller värdens stängning avslutar röstningen. Åskådarröster är frivilliga, kan avaktiveras och blockerar aldrig. Den som tittat live kan känna igen konstnären. Reaktioner fryser vid Nästa, påverkar inga betyg och kan ge flera delade priser. Hoppa över kategorier med noll reaktioner.
* Fritext upp till 200 tecken i separat kategori med värdens möjlighet att avvisa. Den visas som skriven och märks inte automatiskt som barnsäker. Barnvänliga katalogmotiv som förval, vuxenkategorier och negativa reaktioner av som standard. Om tre giltiga val saknas behöver värden bredda kategorin före start eller nästa val.
* Vid tappad värd föreslås 30 sekunders frist. Välj sedan ansluten aktiv i stabil anslutningsordning, därefter ansluten åskådare. Om ingen är kvar reserveras rollen tills någon återansluter. Serverdeadlines gäller fortfarande. Publiken ska aldrig behöva bekräfta start.

## Stafett

Använd den stabila ringen i GAME_RULES. I gemensamt läge beskriver plats s och nästa plats ritar. Parallellt beskriver plats (j+s) mod N kedja j, nästa plats ritar på den. Beskrivaren får bara föregående färdig bild i sin nuvarande kedja. Ritaren får instruktionen och föregående dokument. Spara versioner före och efter även vid uteblivet steg. Lås tidigare lager som förval. Fri ändring kräver en kompatibel värdinställning.

Behåll platser hela stafetten. Vid frånvaro markeras steget som överhoppat med bevarad bild. Nya spelare väntar som åskådare till nästa session. Omfördelning mitt under stafett gör tidigare uppdrag och jämförbarhet svårare att följa. Ingen individuell vinnare som förval. Valfri omröstning i parallellt läge utser favoritkedja, en röst per person oavsett gemensamt bidrag.

## Verifiering

Kontraktsprovet kontrollerar ett varv för 2/3/5/12 deltagare i båda lägen. Uppdragen täcker alla och ingen beskriver åt sig själv i samma steg. Före produktgodkännande kvarstår fullständiga G01–G10 och T01–T04, särskilt delade resultat, rollbyte, bortfall, värdöverlämning, lagerskydd och galleri.
