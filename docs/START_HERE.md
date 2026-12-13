# Startguide för Robert (Windows)

**Fas 0 godkänd. Se grupp 1 i ROADMAP.** För en redan initierad arbetsyta, börja i [granskningsunderlaget](PHASE_0.md). Läs instruktionerna om uppackning nedan bara för en ny kopia. Om GitHub redan har en startcommit ska den lokala grunden bygga vidare på dess historik. Kontrollera innan commit att inget privat följer med. En eventuell push kräver eget beslut.

## 1. Packa upp
Extrahera innehållet så att `AGENTS.md`, `README.md`, `apps`, `modules` och `docs` direkt ligger i:
`C:\...\Projects\Jackbox\` (eller den disk där dina projekt ligger).

Starta PowerShell i mappen (högerklick / Öppna i Terminal). Exempel om projektet finns i din användarmapp:

```powershell
Set-Location "$HOME\Projects\Jackbox"
git --version
node --version
pnpm --version
.\scripts\Initialize-Project.ps1
```

Om PowerShell blockerar skript, läs skriptet först. Kör sedan vid behov `Unblock-File .\scripts\Initialize-Project.ps1` för just filen, eller välj en godkänd körningsmetod på den egna datorn. Ändra inte datorns globala säkerhetspolicy. Paketet innehåller inget installationsskript som hämtar program från nätet.

## 2. Öppna i Codex
Öppna projektroten som arbetsmapp. Starta **enbart arkitektursessionen först**. Klistra in prompten i `docs/agent-prompts/00-architecture.md`. Låt den arbeta igenom fas 0. Granska föreslagna beslut, särskilt budget, hosting, backendtimer och ritkontrakt.

Efter att du godkänt grunden, gör första commit (kontrollera alltid status så att inga privata filer inkluderas):
```powershell
git status
git add --all
git diff --cached --stat
git commit -m "Initialize Jackbox architecture"
```
Git kan be dig konfigurera namn/e-post om detta är ditt första repo.

## 3. Skapa worktrees
När huvudgrenen har den godkända kontraktscommitten, skapa separata worktrees:
```powershell
.\scripts\New-AgentWorktrees.ps1 -Agents drawing-engine,web,auth-profiles,multiplayer
git worktree list
```
Skriptet använder aktuell HEAD som utgångspunkt för nya feature-branches och skapar en syskonmapp `Jackbox-worktrees`. Det returnerar sökvägarna. Det skriver inte över befintliga mappar. Arbeta inte på samma branch i två arbetskopior. Läs AGENT_WORKFLOW innan merge.

Öppna varje worktree som en separat Codexsession. Använd motsvarande prompt i docs/agent-prompts. Starta nästa grupp av agenter först när ROADMAP:s beroenden är uppfyllda. Projektet kan utvecklas av färre agenter och återupptas senare.

## 4. Efter en leverans
Be varje agent visa testresultat, diff och vilken commit som ska granskas. Samordningsagenten granskar och integrerar en branch i taget. Om andra agenter behöver nya kontrakt: uppdatera deras branch/worktree först efter samordning. Låt inte alla modifiera samma pnpm-låsfil.

Inga tjänster, beroenden eller npm-paket är installerade av startpaketet. Arkitekturfaserna ska välja och låsa versioner samt göra en verifierbar lokal utvecklingsmiljö. En offentlig distribution och Supabase-konfiguration görs senare när Robert godkänt det.
