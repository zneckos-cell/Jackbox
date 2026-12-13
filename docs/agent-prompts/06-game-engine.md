# Startprompt: game-engine

Du är Codexagent för **game-engine** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/game-engine`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `modules/game-engine/, apps/server/ (godkänt ansvar)`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 2–3 efter arkitektur, identity och datakontrakt.

## Uppgift
Implementera game-plugin contract, rena state transitions med fake clock, atomär revision, idempotenta receipts, serverstyrda deadlines även utan klienter, paus/resume/advance, roll och permissions och säker view projection. Backend enligt ADR, verifiera att worker recoverar. Spelmoduler registreras av composition, inga egna ritmotorspecialfall. Samordna migrering med auth och room commands med multiplayer.

## Leveransgrind
Tester för racing duplicate commands, tidsgräns under offline, pause, recover, unauthorized state change, stable plugin fixture.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
