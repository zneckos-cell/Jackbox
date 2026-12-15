# ADR 0033 · Galleriurval och behörighetsstyrd historik

## Status

FÖRSLAG för lokal implementation och verifiering.

## Beslut

Galleriurval sorteras på servern före sidindelning. Värden styr gemensam sortering och filter. Motivfilter matchar normaliserad fullständig text. Skaparnamn fryses vid spelstart för stabil sortering även när en deltagare lämnar.

Servern skapar ZIP med alla sessionens galleribilder och metadata efter medlemskontroll i gallerifasen. Arkivet följer inte det aktiva filtret. Gränserna är 2 048 bilder och 64 MiB per arkiv.

Rithistorik lagrar operationens ägare och berört lager. Ångra och gör om kontrolleras mot aktuell behörighet. Inärvd historik saknar behörighet för återställning.

## Konsekvenser

Lagerborttagning, sammanslagning, omordning och låsning avslutar tills vidare spelvyns ångrahistorik. Dessa operationer har fortfarande egna behörighetskontroller. Arkiv över gränsen avvisas.
