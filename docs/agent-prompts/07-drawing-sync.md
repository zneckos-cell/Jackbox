# Startprompt: drawing-sync

Du är Codexagent för **drawing-sync** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/drawing-sync`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `modules/drawing-sync/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 3 först efter stabil operationsmodell och medlemskaps/behörighetskontrakt.

## Uppgift
Bygg operativ livevisning och reconnect: batcha penselsegment separat från committed operations, revisioner/snapshot + cursor, journal+outbox, gap/duplicate/reorder/retry, slutrevision/frys. Alla lager/filter/text/fill/undo/redo ska visas korrekt. Endast behöriga åskådare eller tilldelad stafettvy ser pågående dokument; aktiva ej andras. Byt konstnär snabbt och unsubscribe tidigare, read-only. Ingen video. mät latens och bytes, lokal pensel ska aldrig vänta på transport.

## Leveransgrind
S01–S05 i TESTING; multi-client live, reconnect, no cross-room/role reads, uppmätt latency och throughput, verifierad finalrevision.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
