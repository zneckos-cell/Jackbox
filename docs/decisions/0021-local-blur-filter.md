# ADR 0021 · Lokal oskärpa

**Status: FÖRSLAG för lokal utveckling.**

## Val

Oskärpa använder ett 7×7 boxfilter med radie 3. Fönstret klipps vid bildkanten. RGB-medel viktas med alfa och varje pixel behåller sin alfa. Intensitet blandar ursprunglig färg med medlet. Engine 0.9 krävs.

## Alternativ och följder

Gaussisk oskärpa ger en annan viktning. Glidande summor håller arbetsminnet proportionellt mot bredden utöver resultatbilden. Den spatiala filterkedjan bevarar operationsordning och använder begränsad cache. Prestanda på målutrustning återstår att mäta.
