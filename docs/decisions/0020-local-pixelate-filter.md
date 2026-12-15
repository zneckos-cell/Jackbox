# ADR 0020 · Lokalt pixelkonstfilter

**Status: FÖRSLAG för lokal utveckling.**

## Val

Pixelkonst delar lagret i 8×8 block från dokumentets övre vänstra hörn. RGB-medel viktas med alfa. Varje pixel behåller sin alfa. Intensitet blandar ursprunglig RGB med blockets medel. Engine 0.8 krävs.

## Alternativ och följder

Närmaste granne ger ett annat resultat vid transparenta kanter. Alfa från helt transparenta pixlar påverkar inte medlet. Filterordning behöver bevaras även när spatiala och punktvisa filter kombineras. Spatiala kedjor kan kräva hel omkomposition och mer minne. Prestanda på målutrustning återstår att mäta.
