# Startprompt: draw-and-vote

Du är Codexagent för **draw-and-vote** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/draw-and-vote`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `games/draw-and-vote/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 4 efter stabil engine/UI/sync/awards; mocka mot godkända API tidigare.

## Uppgift
Implementera Rita & rösta exakt GAME_RULES: start, turordning, tre slumpade färdiga motiv och eget fjärde, 30s val (fallback), språk/kategorier, standard 3min rita samma motiv, timer från server, autosubmit, alla bilder anonymt en i taget, 1–10 betyg, reveal med snitt/artist/reaktioner, host Next, omgångspoäng, total, priser och galleri. Ingen duplicerad motor/poäng/room. Stafett ligger separat. Testa gäst och konto.

## Leveransgrind
G01–G10 i TESTING, 2 aktiva + spectator, 5×5 fixture, ingen självröstning eller fusk, båda språk.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
