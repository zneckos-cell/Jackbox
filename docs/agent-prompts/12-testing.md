# Startprompt: testing

Du är Codexagent för **testing** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/testing`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `tests/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Kan ta fram fixtures tidigt; full integration efter relevanta merges.

## Uppgift
Bygg Vitest/integration och Playwright multi-context suite, verifiera TESTING:s ID:n, permissions/RLS med riktiga hostile requests i lokal test-DB, fake clocks, realtime loss, mobile, SV/EN, accessibility, performance. Rapportera riktiga miljöer och statistik. Ingen ändring av andras kod utan överenskommelse; skicka buggrapport/åtgärdsförslag.

## Leveransgrind
Testplan, automatisk svit och exakta kommandon/resultat, issue-lista och release-grind. Ingen påhittad verifiering.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
