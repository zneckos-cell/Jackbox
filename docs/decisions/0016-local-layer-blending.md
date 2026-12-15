# ADR 0016 · Lokal lagerblandning

**Status: FÖRSLAG för lokal utveckling. Serversynk är öppen.**

## Val

Engine 0.6 stöder normal, multiply, screen och overlay genom befintlig layerBlend. Operationen journalförs på olåsta lager. Äldre dokument behåller normal blandning och avvisar nya blandningsoperationer.

## Alternativ och följder

Att använda samma operation bevarar kontraktets struktur. Blandningen beräknas med källans och underlagets alfa samt lageropacitet. Normala lager behåller befintliga snabbvägar. Lager med andra blandningslägen behöver korrekt sammansättning även vid förhandsvisning och export. Serverförhandling och fysisk mobilverifiering återstår.

## Verifiering

Prova transparenta och opaka underlag, opacitet, lås, historik, återspelning och lokala pixelprov i webbläsaren.
