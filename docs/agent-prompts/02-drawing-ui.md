# Startprompt: drawing-ui

Du är Codexagent för **drawing-ui** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/drawing-ui`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `modules/drawing-ui/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 2 (mock mot godkända kontrakt tidigare). Stabilt drawing-engine-API före integration.

## Uppgift
Implementera originaleditor för enkelt/avancerat läge, tillgänglig layout, alla 16 verktyg, palett/pensel, timer/prompt/Klar via props, lager/filter/historik, touch/stylus/zoom/pan och kortkommandon, read-only spectator canvas. Byt mode utan dokumentförlust. Gör mobil/desktop testbar. Använd samma motor och lokalt responsivt drag, ej direkta nätverksanrop. Svenska/engelska keys i samråd med localization-ägaren.

## Leveransgrind
UI fungerar med mock och sedan riktiga engine, keyboard/touch, mode, read-only och local restore; inga egna ritstateimplementationer.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
