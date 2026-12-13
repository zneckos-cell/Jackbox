# Arkitektur (förslag inför fas 0)

## Monorepo
Använd gemensamt Git-repository och pnpm workspaces. Engelska paketnamn, TypeScript/React för web (förslag). Håll delade paket små, undvik cykliska imports. Varje package har separat ansvar, test och publik API. En serverkomponent kan vara nödvändig även om frontend är statisk. apps/server och supabase är alternativ eller kompletterande enligt godkänd ADR; startpaketet skapar apps/server som reserverad plats.

| Path | Äger |
| --- | --- |
| apps/web | Routing, app-shell, providers, composition av spel, studio och kontovyer |
| apps/server | Reserverad för auktoritativ session/worker/API vid behov |
| modules/drawing-engine | Dokument, renderer, verktyg, historik, snapshot + operationer, export |
| modules/drawing-ui | React/UI-adapter, verktygspaneler, enkel/avancerad, genvägar, input-vy |
| modules/drawing-sync | Liveåskådare, revision/journalreparation, snapshotöverföring, adaptrar |
| modules/multiplayer | Rumskod, medlemskap, lobby, presence, reconnect, host, rollhantering |
| modules/game-engine | Gemensamma faser, kommandon, deadline, transitions, plug-in kontrakt |
| modules/authentication | Auth-adapter, gäster, login, reset, sessionspersistens |
| modules/profiles | Kontoinställningar, privata data och statistik |
| modules/awards | Reaktioner, poängaggregation, priser, finalpresentation/galleri-delar |
| modules/localization | Svenska/engelska dictionaries och format |
| games/draw-and-vote | Specifik state machine, motiv, poängregler och UI-komposition |
| games/drawing-relay | Gemensam och parallell spellogik, historik och slutpresentation |
| games/drawing-studio | Lokal ritstudio, projektvyer, ingen sessionstimer |
| shared/types | Gemensamma kontrakt (förslag), IDs, schemas; inga UI/DB-imports |
| shared/ui | Original UI-komponenter och tillgänglighetsbas |
| shared/config, shared/utils | Miljövalidering, små rena hjälpfunktioner |
| supabase | Migrationer, RLS, functions och seeds |
| assets | Egna/licensierade ikoner, penslar, ljud och bilder |
| tests | Tvärmodulära integrationer, E2E, prestanda |

## Tillåten beroenderiktning
* shared/types/utils/config/localization är lösa baser. drawing-engine använder endast egna eller minimala rena kontrakt; inget DOM-UI/React, spel, auth, supabase. Renderer får använda Canvas APIs bakom adapter för testbarhet.
* drawing-ui importerar drawing-engine, shared/ui, localization; ingen direkt multiplayer.
* drawing-sync importerar drawing-engine, kontrakt, nättransportadapter. Ingen spelregel. Ett ritdokument kan renderas i read-only view genom drawing-ui utan att drawing-ui äger nätverk.
* multiplayer ansvarar för room/presence/reconnect och anropar auktoritativ game-engine; game-engine är UI-oberoende med adapters för persistence/clock. Game-specifika state machines implementerar engine-kontrakt, registreras vid composition; engine importerar inte spelen direkt.
* game modules importerar engine, sync, drawing-ui, awards, localization som behövs, inga korsimports mellan spel.
* authentication och profiles har publika API; profiles behöver identitet och lagring men autentisering ska inte bero på spel.
* apps/web är översta kompositionslager. Server/DB-adaptrar är den faktiska auktoriteten. shared/ui får inte importera spel. Undvik delad "everything"-modul.

## Teknikförslag (arkitekturagenten verifierar aktuell version/kapacitet)
React + TS + Vite, pnpm workspace, Canvas 2D raster med WebGL/worker vid behov, IndexedDB. Vitest och Playwright, Git/GitHub. Supabase Auth + Postgres, Realtime (privat channel/presence/event), Storage (private buckets och behörig kortlivad åtkomst). Vercel eller annan lämplig frontendhosting. Föreslagna teknikval, inte garanterad kostnad eller funktionskapacitet; undersök aktuella limits och pris för 12 spelare och livebilder, fria nivåer kan ändras.

## Serverauktoritativ game-engine
Faser med explicit tillåtna kommandon och auktoritativ serverklocka. Varje kommandos payload valideras (typ, spel, runda, revision, medlemskap, roll, rätt fas, ägare, deadlines). Atomär uppdatering av session state + event + aggregat (transaktion/optimistisk låsning). Kommando-ID unikt, upprepning ger tidigare utfall utan dubletter. Klienter får endast vy som matchar behörighet (inte förlita sig på att gömma data i UI).
Server bestämmer start/stop; tid anges i UTC timestamp/deadline, klient visualiserar med serveroffset och uppdaterar vid reconnect. Deadline sköts av pålitlig worker/scheduler eller backendprocess även när alla webbläsare stängs. Låt schemalagda idempotenta transitions kontrollera phaseRevision. Vid driftstopp återuppta från lagrad state/nextDeadline, inte från klientens lokala timer. Paus lagrar kvarvarande tid och ny deadline vid resume. Validera inlämning mot serverns mottagning/deadline; dokumentera definierad grace-policy och testa.
Realtime är transport, inte auktoritativ spellogik. När push tappas, hämta server snapshot på nytt; presence är indikativt, servern äger medlemskap. En server/API med autentiserad åtkomst och rumsmembership-kanaler behövs för liveoperations. Broadcasta aldrig andra spelares privata snapshots till hela rummet.

## Ritdata, synk och resurser
Canvaspixlar lokalt omedelbart, lagra komprimerade snapshots/checkpoints, ops med ID/revision och begränsad storlek. Begränsa frekvens och payload, ratelimits/retry/backoff, privata channels per rum/drawing och serverauktoriserad läsbehörighet. Snapshot + efterföljande ops ska vara ordnade och versionskompatibla; hämta om vid gap. Slutbild renderas från fryst revision. Inte 60 kompletta PNG/s; mät olika strategier och kostnad. Om browsern inte kan persist:a utkast, visa risk. Ej obegränsad öppen Storage.
Fas 0 definierar kontrakt och prototyp innan parallell implementering. Inkludera minimal mocktransport för ritstudio och UI utan nätverk.

## Publicering och drift
Projektets .env.example är platshållare, inte inkopplad tjänst. Hemligheter endast i server/hostmiljö; klientkonfiguration får endast använda avsedda publika nycklar med RLS. Lokal dev med testdata, staging separat från prod, migrationer versionshanteras och testas rollback/restore i isolerad miljö. Varken skapa tjänster, betaltjänst, publik GitHub eller publicera utan Robert. TLS, rate limits, monitoring, rumsutgång/retention, logga bara nödvändig metadata utan autentiseringsuppgifter och privata motiv/bilder. Stäm av budget och villkor innan driftstart.
