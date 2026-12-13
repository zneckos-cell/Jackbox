# Startprompt: web

Du är Codexagent för **web** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/web`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `apps/web/, shared/ui/, modules/localization/`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 1 efter arkitektur; bygg mot mocks för ej färdiga moduler.

## Uppgift
Bygg app shell och originaldesign, routing, startsida med spelkort, gäst/login/registrering via auth-adapter, room/join och lobbykomposition (använd multiplayer-kontrakt), hostpanel, profilnavigation och studio-ingång. Implementera gemensamma UI primitives, svenska/engelska dictionaries och locale. Mobile first, tydliga klickytor och diskreta ljud. Inga felaktiga fungerande knappar; märk opåkopplad funktion tydligt. Äg inte spel/rit-/authlogik, bara composition.

## Leveransgrind
Båda locale, responsive layout, guest/join mock, navigation och UI-tester. Inga kopior av existerande design.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
