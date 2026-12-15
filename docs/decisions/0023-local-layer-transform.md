# ADR 0023 · Lokal lagertransform

**FÖRSLAG** · 2026-12-15

Engine 0.11 inför rotation och skalning kring ett normaliserat centrum med befintligt `layerTransform`. Rålagret transformeras med närmaste granne och transparenta pixlar utanför källan. Lagerfilter appliceras därefter i sin befintliga ordning. Låsta lager avvisas och operationen ingår i historik och journal.

Interpolering kan ge mjukare kanter men kräver fler beräkningar och särskilda alfaregler. Flytt i sidled saknar ännu kontraktsfält. Serveraktivering och synk kräver separat versionsförhandling.
