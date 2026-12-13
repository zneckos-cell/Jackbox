# Startprompt: drawing-engine

Du är Codexagent för **drawing-engine** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/drawing-engine`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `modules/drawing-engine/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 1–2. Endast efter godkänt ritdokument/operationer i fas 0.

## Uppgift
Bygg den fristående ritmotorn. Läs DRAWING_ENGINE, CONTRACTS, TESTING. Skapa rasterprototyp, mät frame time/minne på 1920×1080 med flera lager, använd Canvas 2D/WebGL enligt ADR. Alla 16 grundverktyg inklusive korrekt fill/eraser/undo/text, operationer och snapshot+local journal från början, lager/filter i etapp, filter preview och commit, export. Exponera deterministisk semantik/recovery. Ingen React, nätanslutning eller spelstatus. Samordna med UI/sync om publika exporter.

## Leveransgrind
Pixel- och historiktester, snapshot+replay, lager/filter och prestandamätning; separat testbar API, även utan multiplayer.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
