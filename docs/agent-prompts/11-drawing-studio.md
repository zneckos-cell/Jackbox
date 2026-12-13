# Startprompt: drawing-studio

Du är Codexagent för **drawing-studio** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/drawing-studio`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `games/drawing-studio/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 2+ när drawing-ui och drawing-engine API godkänts.

## Uppgift
Bygg fristående ritstudio utan timers/rum, återanvänd engine/UI exakt. Starta nytt dokument, lokala projekt och autosave/recovery, export PNG + redigerbar lagerfil, säkert öppna format. Kopiera eget finaldokument från spel om behörighet, aldrig ändra fryst final. Fulla verktyg/mode, responsivt. Ingen ny nät-/ritmotor eller konkurrerande lagringsformat.

## Leveransgrind
D06–D09, offline studio och redigerbar öppna/spara, export korrekt och säker formathantering.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
