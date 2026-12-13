# Startprompt: awards

Du är Codexagent för **awards** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/awards`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `modules/awards/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 2–4 efter godkända betyg/reaktionskontrakt.

## Uppgift
Bygg rena aggregation/awards och presentationskomponenter som återanvänds: 1–10 exakta snitt/total och tie enligt beslut, count av distinkta reaktioner, fryspunkt, flera typer, personliga kategorier och skip noll. Åskådare valfritt, ingen egen bildröst/reaktion i Rita & rösta, servervaliderat. Galleri, sortering/filtrering och pris-presentation kan integreras; export endast behörig. Stafett delar reaktion/presentation men har ej individuell vinnare som default.

## Leveransgrind
Deterministiska fixtures för tie/null/vote count, multipla vinnare, frysta reaktioner, 25-bildsgalleri, inga dubbletter.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
