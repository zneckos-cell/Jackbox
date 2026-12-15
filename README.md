# Jackbox | Projektets startpaket

Startpaket för Roberts privata spelplattform. Arbetsnamnet Jackbox används internt; välj ett eget publikt namn, logotyp och formspråk innan eventuell offentlig lansering. Vi bygger egna spel, inte en kopia av en befintlig spelprodukt.

**Lokal spelserver och webbklient finns.** Se [roadmapen](docs/ROADMAP.md) för verifierat läge och återstående arbete. [Fas 0](docs/PHASE_0.md) dokumenterar grundbesluten.

För lokalt spel med PostgreSQL på Windows, följ [lokalguiden](apps/server/LOCAL_SETUP.md) och kör `.\scripts\Start-LocalGame.ps1`. Webbens adress visas när tjänsterna är redo. Två gäster kan använda separata webbläsarprofiler.

## Prova grunden lokalt

Från projektroten med Node.js 26.13.1 eller 24.24.0 och pnpm 11.25.0, kör följande efter granskning av beroendena.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
pnpm test:canvas
```

Sista kommandot förutsätter byggresultatet från `pnpm check` samt installerad Edge på Windows eller Chrome på övriga system. Se [TESTING](docs/TESTING.md). Ingen inloggning behövs.

## Börja här

1. Packa upp ZIP-filen så att denna fil ligger i `Projects\Jackbox\README.md`. Öppna inte en extra Jackbox-mapp inuti projektet.
2. Installera Git, en stödd Node.js LTS och pnpm om du saknar dem. Kontrollera i PowerShell: `git --version`, `node --version`, `pnpm --version`.
3. Öppna själva Jackbox-mappen i Codex. Läs [START_HERE.md](docs/START_HERE.md).
4. Kör PowerShellskriptet `scripts\Initialize-Project.ps1` för att kontrollera strukturen och initiera Git, om det inte redan är ett repository.
5. Låt arkitekturagenten genomföra fas 0. Läs [agentens startprompt](docs/agent-prompts/00-architecture.md). Granska arkitekturen innan du startar implementeringsagenterna.
6. Gör en Git-commit av den godkända grunden. Skapa separata arbetskopior med `scripts\New-AgentWorktrees.ps1`. Öppna rätt worktree i varje Codexsession. Se [AGENT_WORKFLOW.md](docs/AGENT_WORKFLOW.md).

## Vision

En gemensam, mobilanpassad spelplattform där ett kompisgäng på Discord kan skapa privata rum, ansluta med kod och spela originalspel utan att behöva administrera allt själva. Spelaren behöver bara välja namn, bli redo, spela och ha roligt. Konton är frivilliga. Svenska och engelska från dag ett.

Första produkterna:
* Rita & rösta
* Ritstafetten, gemensamt och parallellt läge
* Fristående ritstudio

Framtida spel: Quiz, tankeövningar och fler egna partyspel.

Ritmotorn är högsta prioritet. Samma motor ska fungera för alla ritspel, mobil och dator, enkelt och avancerat läge, lokal återställning och liveåskådare.

## Läsordning

| Fil | Syfte |
|---|---|
| [AGENTS.md](AGENTS.md) | Instruktioner för alla agenter |
| [REQUIREMENTS.md](docs/REQUIREMENTS.md) | Övergripande krav och beslut |
| [DRAWING_ENGINE.md](docs/DRAWING_ENGINE.md) | Ritmotor, studio och livevisning |
| [GAME_RULES.md](docs/GAME_RULES.md) | Regler för Rita & rösta och Ritstafetten |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Föreslagna teknikval och systemdesign |
| [CONTRACTS.md](docs/CONTRACTS.md) | Föreslagna kontrakt innan parallellt arbete |
| [DATABASE.md](docs/DATABASE.md) | Datamodell och behörigheter |
| [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Utseende, interaktion och språk |
| [ROADMAP.md](docs/ROADMAP.md) | Etapper, beroenden och leveranskriterier |
| [TESTING.md](docs/TESTING.md) | Teststrategi och acceptanstester |
| [AGENT_WORKFLOW.md](docs/AGENT_WORKFLOW.md) | Worktrees, ansvar och mergeordning |
| [DECISION_LOG.md](docs/DECISION_LOG.md) | Beslut, förslag och öppna frågor |
| [CHANGELOG.md](docs/CHANGELOG.md) | Ändringshistorik |

Inga API-nycklar, lösenord eller privata uppgifter får läggas i Git.
