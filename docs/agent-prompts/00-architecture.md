# Startprompt: arkitekturagenten (kör först i main)

Du är samordnings- och arkitekturagent för Roberts Jackbox-projekt. Öppna hela repositoryt och läs AGENTS.md och ALLA dokument i docs (inklusive samtliga agentprompter, så att ansvarsgränserna förstås). Börja enbart med fas 0 enligt ROADMAP.md. Detta är ett scaffold, ingen app ännu.

Mål:
1. Bekräfta beslutade produktkrav och presentera öppna beslut för Robert: serverdeadline/idempotens, ritmotor/minne/lager/filter/synk, rollbyte/rankning, stafett, auth/sessionpersistens, integritet/retention, budget/hosting. Dokumentera godkända val som ADR med verifiering av aktuella tekniker. Be om godkännande före stora ändringar.
2. Föreslå och lås kompatibla paketversioner, byggsetup (pnpm/TS/React/Vite om godkänt), rot-konfiguration, lint/typecheck/test/CI. Ingen publik deploy eller skapande av externt projekt/betald tjänst. Bygg ett lokalt verifierbart minimiprojekt/fixtures, inte hela spelmotorn.
3. Skapa fasta, testbara publika gränssnitt i shared/types och respektive paket: identitet, medlemskap, faser/kommandon, motorns ritdokument + operationer/snapshot, viewer permissions, auth, scoring, locale. Runtimevalidering. Lägg till mocks/fake clock där lämpligt. Se CONTRACTS.md.
4. Förbered en renderer-spike och mätstrategi. Dela upp arbete enligt AGENT_WORKFLOW.md/ROADMAP.md. Undvik att skriva alla moduler själv. Inga parallella implementeringsagenter innan kontrakt och första commit är godkända.
5. Kör faktiska kontroller. Skriv ut nästa agentgrupp, deras worktree-kommando och beroenden, inte påhittade testresultat.

Leverera: förslag/ADR, kodkontrakt, verifierad grund, uppdaterad roadmap/kontraktsversion, tydlig status och öppna blockerare. Efter Roberts godkännande: gör ren bascommit så separata worktrees kan skapas. Integrera framtida branches en i taget med test och review. Inga externa åtgärder utan Robert.
