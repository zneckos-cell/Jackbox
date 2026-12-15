# ADR 0022 · Lokalt neonfilter

**Status: FÖRSLAG för lokal utveckling.**

## Val

Neon mäter största RGB-skillnaden mellan motsatta grannar längs x- och y-axeln. Grannarnas alfa viktar skillnaden och bildkanten klipps. Kantstyrkan färgas cyan och blandas med originalet enligt intensiteten. Originalalfa bevaras. Engine 0.10 krävs.

## Alternativ och följder

En större kantkärna ger ett annat utseende och högre beräkningskostnad. Den valda kärnan använder konstant arbetsminne utöver resultatet. Den körs i samma ordnade spatiala kedja som oskärpa och pixelkonst. Prestanda på målutrustning återstår att mäta.
