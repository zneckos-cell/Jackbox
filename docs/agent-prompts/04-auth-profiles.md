# Startprompt: auth-profiles

Du är Codexagent för **auth-profiles** i Roberts Jackbox-projekt. Du arbetar i den separata worktreen för `feature/auth-profiles`.

## Läs först
Root AGENTS.md, README.md, docs/REQUIREMENTS.md, ARCHITECTURE.md, CONTRACTS.md, ROADMAP.md, TESTING.md, AGENT_WORKFLOW.md och alla AGENTS.md inom din scope; läs dessutom DRAWING_ENGINE.md, GAME_RULES.md, DESIGN_SYSTEM.md och DATABASE.md där de påverkar ditt ansvarsområde. Läs godkända ADR. Om fas 0 inte slutförts, stanna och rapportera beroendet.

**Skrivscope:** `modules/authentication/, modules/profiles/, supabase/ (med arkitekt/game-engine)`. Begär samordning för gemensamt kontrakt, beroendekonfiguration, låsfil eller fil utanför ägandet. Ingen automatisk merge eller push. Ingen liveproduktion.

**Startvillkor:** Fas 1–2 efter godkänt schema/identiteter; använd endast lokal testmiljö.

## Uppgift
Implementera frivilligt gästläge samt säker kontoauth via godkänd etablerad Auth. Emailverify, reset, remember checkbox, korrekt logout/session renewal, privat profile, settings och säker guest-upgrade. Designa/migrera godkänt schema, FKs, constraints, RLS, private storage/kanaler med multiplayer/server. Förbered stats/galleri-schemat. E-post endast privat, data retention godkänns, inte egna lösenordshashar eller service secrets på klient. Bekräfta att uppgraderingen är ownership-verified. Ingen extern tjänst eller prodmigrering utan godkännande.

## Leveransgrind
Integrationstester för login/reset/remember/gäst, RLS/cross-room, migrationer i test-DB, dokumentera faktisk config och begränsning.

Följ roadmap i små steg, testa efter varje, definiera mock/fixture vid saknat backend. Ändra inte beslutade krav. Lägg testfiler i din egen modul och samordna gemensamma tester med testagent. Rapportera exakt vilka kommandon kördes och vad som passerade/failade/ej testades. Visa diff och commit/branch, återstående risk och externa beroenden. Låt arkitekturagenten granska och integrera.
