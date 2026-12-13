# Startprompt: drawing-relay

Du är Codexagent för **drawing-relay** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/drawing-relay`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `games/drawing-relay/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 5 efter stabil ritmotor och game-engine, mocka turmappning tidigt.

## Uppgift
Bygg båda stafettlägena inom samma plugin: gemensam och parallell, 30 sek beskriva, 3min rita som default, deterministisk ring enligt GODKÄND GAME_RULES, tidigare dokument + lagerskydd, varje spara steg/instruktion och artist, skip/reconnect. Parallell assignment bara aktuellt dokument, spectator enligt behörighet. Slideshow före/efter, galleri, export/GIF efter godkänd scope, ingen individuell vinnare som standard.

## Leveransgrind
N=2,3,5,12 fixtures, unika uppdrag i varje fas/chain, lagerskydd, pris/galleri enligt scope. Fullt flöde i båda modes.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
