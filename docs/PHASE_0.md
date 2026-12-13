# Fas 0 · Granskningsunderlag för Robert

**Godkänd av Robert 2026-12-13.** Beslutet omfattar ADR 0001–0005, kontrakt 0.1.0, lokal bascommit och förberedelse av grupp 1. Ingen publicering eller drift ingår.

## Vad ligger fast?

[D01–D12](DECISION_LOG.md) gäller. Privata rum, värd och två startbekräftelser för alla aktiva. Gäster och frivilliga profiler från första spelbara versionen. Svenska och engelska. Samma ritmotor med 16 grundverktyg, enkelt och avancerat läge, lager, filter, lokal återställning och behöriga liveåskådare. Rita & rösta har tre motiv plus eget, tre minuters rittid som standard, anonym bedömning, 1–10, reaktioner och priser. Ritstafetten har båda lägena och 30 sekunders instruktion som standard. Ritstudio är fortsatt planerad. Ingen kopiering av andras gränssnitt eller spelmaterial.

## Godkända riktlinjer

| Fråga | Samordnarens rekommendation | Följd |
| --- | --- | --- |
| [0001 · Teknik](decisions/0001-local-toolchain.md) | Behåll provade versioner och de tre ingångarna i [kontrakt 0.1.0](CONTRACTS.md). Ta ställning till React/Vite för webb innan implementation. | Enkel första byggkedja. Webbberoenden och tjänste-SDK återstår att granska och låsa. |
| [0002 · Ritning](decisions/0002-drawing.md) | Börja med Canvas 2D, glesa lager, lokala bildutsnitt för historik och journal. Prova 20 lager och 100 steg på mobil. | Minnestak, kodning och återgivning av filter kräver fler mätningar. |
| [0003 · Server](decisions/0003-server.md) | Beständig worker med Postgres, unika kvitton och fryst revision vid serverns tidsgräns utan respit. | Kan driva spelet även med alla klienter stängda. En sen offlineändring får sparas lokalt men räknas inte. |
| [0004 · Resultat](decisions/0004-participation.md) | Lås startlistan, redovisa ofullständiga serier separat och dela exakta likaresultat. | Sen anslutning kan ge rundresultat utan orättvis totalplacering. |
| [0004 · Stafett](decisions/0004-participation.md) | Fast ring, se föregående bild i tilldelad kedja, låsta äldre lager som förval, markera överhoppade steg. | Nya spelare kan följa som åskådare tills nästa stafett. |
| [0005 · Konto och integritet](decisions/0005-identity-and-budget.md) | Serverhanterad gäst- och kontosession, frivillig ihågkomst, 24 timmars inaktivitet för tillfälliga rum. | Gallring, delade bilder och kontoexport behöver beslut före datalagring. |
| [0005 · Drift](decisions/0005-identity-and-budget.md) | 0 kr i ny månadskostnad under lokala prov. Ta ställning till hosting efter trafikmätningar. | Gratisnivån i räkneexemplet täcker inte maximal sändningstakt. Inget driftavtal är valt. |

Övrigt öppet är separat åskådartak, mobil utformning, tillgänglighetsprov, avancerade extraverktyg, kategorier och profilhistorik. Föreslår 44×44 CSS-pixlar som första mål för touch och att testa tangentbord, skärmläsare och minskad rörelse tidigt. Namn och domän behövs först inför publicering. Arbetsnamnet används internt.

## Faktiskt kontrollerat

* `.\scripts\Initialize-Project.ps1` initierade Git. Hämtade och kontrollerade befintlig `origin/main`. Ingen tidigare lokal historik fanns. Den enda befintliga GitHub-filen var README.md.
* `pnpm install --ignore-scripts` och `pnpm install --frozen-lockfile --ignore-scripts --offline` lyckades. Windows krävde åtkomst utanför sandlådan för Git-metadata, paketlager och den isolerade Edge-körningen.
* `pnpm check` passerade med lint på 21 filer, strikt typkontroll, 17/17 tester, bygge av kontrakt och prov, laddning av byggda exporter och beräkningsprov. `node --test "shared/types/tests/*.test.ts"` passerade på både 24.24.0 och 26.13.1. Separat typkontroll av `exports.mjs` mot byggda deklarationer passerade också.
* `pnpm test:canvas` passerade två gånger för 1920×1080 med 1/5/20 lager. Se [mätvärden och avgränsning](decisions/0002-drawing.md). Första försöket med direkt Edge-utskrift gav ingen rapport. Det ersattes av automatisk validering via Playwright Core. En lintvarning från genererad JS försvann när byggkatalogen undantogs.
* `git diff --check` och `git diff --cached --stat` samt separat jämförelse mot det uppackade startpaketet. Git visar huvuddelen av startpaketet som ospårat. Inget är förberett för commit. Granska alla filer igen innan den första committen.

**Kvarstår.** CI-filen är lokalt lintad. GitHub Actions har inte körts. Testerna gäller datakontrakt, lokala testdubblar, ringalgoritm och ett litet pixelprov. Ingen färdig motor, app, riktig serverklocka, databas, autentisering, RLS, mobilmätning, flerklientstest eller verifierad driftkostnad. Inget fullständigt acceptansscenario i [TESTING](TESTING.md) är avklarat enbart genom dessa prov.

## Berörda filer relativt startpaketet

* Roten och CI har ändringar i `README.md`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `biome.json` och `.github/workflows/phase-zero.yml`.
* `shared/types/` innehåller `README.md`, `package.json`, `tsconfig.build.json`, `src/{index,primitives,platform,game,drawing,transport,testing}.ts` och `tests/{drawing.test.ts,platform.test.ts,exports.mjs}`.
* `scripts/phase-zero/` innehåller `renderer-budget.ts`, `renderer-spike.html`, `renderer-spike.ts`, `run-canvas.ts` och `tsconfig.json`.
* `docs/` har ändringar i `PHASE_0.md`, `START_HERE.md`, `ROADMAP.md`, `CONTRACTS.md`, `DECISION_LOG.md`, `TESTING.md`, `CHANGELOG.md` samt de fem länkade beslutsförslagen. Inga ändringar i spel, appar, övriga moduler, agentinstruktioner eller databas.

## Grupp 1

1. I Codex används Git-worktrees under ~/.codex/worktrees/jackbox-<agent>/Jackbox på feature/<agent>. Kör inte syskonmappsskriptet en gång till. Ritmotorns första delmål är ett lokalt dokument med penna, en ångra-enhet per drag och pixelprov av återspelning. Se respektive startprompt.
2. För en ren godkänd bas anger projektets [arbetsflöde](AGENT_WORKFLOW.md) följande manuella PowerShell-kommando. Det har inte körts.

```powershell
.\scripts\New-AgentWorktrees.ps1 -Agents drawing-engine,web,multiplayer,auth-profiles
git worktree list
```

| Grupp 1 | Beroende och ägarskap |
| --- | --- |
| [drawing-engine](agent-prompts/01-drawing-engine.md) | Prioriteras först. Godkänt dokument, operationer och mätplan. Äger enbart motorn. |
| [web](agent-prompts/03-web.md) | Godkänd webbteknik, publika ingångar och testdubblar. Äger apps/web, shared/ui och localization. |
| [multiplayer](agent-prompts/05-multiplayer.md) | Medlemskap och rumskontrakt. Börjar med rena lobbytester och testdubblar. |
| [auth-profiles](agent-prompts/04-auth-profiles.md) | Först efter godkänt identitets- och schemaförslag. Äger auth, profiler och samordnade lokala migrationer i supabase/. |

Samordnaren äger låsfil och gemensamma kontrakt. `apps/server` reserveras för game-engine i grupp 2. Därför använder grupp 1 testdubblar för serverfunktioner. Integrera en gren i taget och kör kontroller efter varje granskning.
