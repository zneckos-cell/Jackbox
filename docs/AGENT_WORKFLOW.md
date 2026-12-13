# Parallellt arbete med Codex

## Ansvar och branches
Arbeta i separata Git worktrees. Detta isolerar arbetsfiler och stage, inte git-historik eller konflikter. Branches är lokala till Git repositoryt. Alla agenter läser root AGENTS.md och sin egen modul. Inga agenter får skapa parallella motorer eller ändra globala kontrakt utan beslut.

| Agent / Branch suffix | Skrivansvar | Beroenden |
| --- | --- | --- |
| architecture (main) | root configs, shared/types, docs centralt, integration; koordinera server/DB | först |
| drawing-engine | modules/drawing-engine | contracts |
| web | apps/web, shared/ui, localization (samordnat) | contracts |
| auth-profiles | modules/authentication, modules/profiles, supabase migrationer (samordnat) | contracts |
| multiplayer | modules/multiplayer | contracts |
| drawing-ui | modules/drawing-ui | engine public API, shared UI/contracts |
| game-engine | modules/game-engine, apps/server (tilldelat) | common contracts, auth/data migration ownership |
| drawing-sync | modules/drawing-sync | drawing ops/snapshot, room permissions, engine |
| awards | modules/awards | rules/contracts |
| draw-and-vote | games/draw-and-vote | engine, UI, multiplayer, sync, awards |
| drawing-relay | games/drawing-relay | gemensamma API |
| drawing-studio | games/drawing-studio | drawing-engine/UI |
| testing | tests/, tvärmodulära testfixtures | kontrakt och integration |

Varje prompt finns i docs/agent-prompts. Agentnamn används som -Agents parameter. architecture arbetar i repo-roten och får inte separat feature-worktree som standard. Flera subagenter kan användas inom en tilldelning om användaren vill, men samma skrivfil får inte ägas parallellt. För ändringar utanför skrivscope begär ägare granskning.

## Worktrees
Förutsätter Git-repo med initial commit. Arbeta i färdig fas 0 commit. Kör från repo-roten:
```powershell
.\scripts\New-AgentWorktrees.ps1 -Agents drawing-engine,web,multiplayer,auth-profiles
git worktree list
```
Skapa endast grupper som är redo. Skriptet skapar `feature/<agent>` i mappen bredvid repo, under `Jackbox-worktrees/<agent>` (om repo heter Jackbox). Anger `-Agents` utan mellanslag i kommaseparerad lista i PowerShell. Utan argument skapas endast worktrees för första gruppen. Skriptet vägrar befintliga målmappar och använder befintliga branches enbart när de inte redan är checkoutade; då bevaras branchens HEAD, inte automatisk reset. Skriptet installerar inte beroenden eller pushar kod. På varje worktree måste paket kunna installeras efter godkänd arkitektur; samordnare låser beroenden.
Starta en separat Codexsession i varje worktree, klistra in dess prompt. Säg att den ska hålla sig till sökvägar och commit:a isolerad leverans (efter granskning/test; agenten ska inte själv mergea main).

## Leverans och integration
1. Agent rapporterar branch, base och commit, ändrade filer, tester mätt/fail, eventuella förändringar av gränssnitt och kvarstående blockerare.
2. Samordnaren granskar `git diff main...feature/<agent>`, kontrollera status och testresultat, granska säkerhet och kontrakt. För rena tester utan riktiga tjänster, använd mocks.
3. Gör merge på main endast när den är ren, efter att du godkänt diffen. Exempel: `git merge --no-ff feature/drawing-engine`. Vid konflikter: lös med berörda ägare, kör hela testkedjan. Inga tvingade resets eller force push. Om commitkedjor är blandade, koordinera cherry-pick i stället.
4. Publicera nya contracts/fixtures till de beroende agenterna. De kan i respektive worktree uppdatera sin feature branch med godkänd main, t.ex. `git merge main` efter ren status. En worktree per branch.
5. Avsluta när branch merged och ändringar sparade. `git worktree remove <path>` bara vid ren worktree; använd inte force. Ta inte bort branches automatiskt. Dokumentera faktisk ändring i CHANGELOG.

## Hantering av låsfil och migrationskonflikt
Samordnaren äger root lockfile, tooling och package graph; en agent kan föreslå nödvändigt dependency via rapport och separat package ändring. Integrera package manifester innan uppdatering av låsfil. Ej signerade eller okända paket utan granskning. Auth/data-ägaren koordinerar unika migration timestamps, RLS/constraints med backend. Ingen migration körs automatiskt mot produktion.
