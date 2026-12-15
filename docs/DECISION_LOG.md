# Beslutslogg

2026-12-15 · [ADR 0040](decisions/0040-account-data-lifecycle.md) föreslår en plan för kontoexport och radering. Lagringstider och delade verk är öppna.

2026-12-15 · [ADR 0039](decisions/0039-local-game-sounds.md) föreslår lokal Web Audio för frivilliga spelljud och beskriver webbläsarens begränsningar.

2026-12-15 · Robert godkände uttrycklig gästuppgradering med historik och teckningar enligt [ADR 0038](decisions/0038-explicit-guest-upgrade.md).

2026-12-15 · [ADR 0037](decisions/0037-guest-account-linking.md) lämnar valet om gästuppgradering öppet och beskriver säkerhetsvillkor för eventuell länkning.

2026-12-15 · [ADR 0036](decisions/0036-local-account-game-identity.md) föreslår lokal kontoidentitet i spelrum med återkallbara spelreferenser. Gästlänkning är öppen.

2026-12-15 · [ADR 0035](decisions/0035-local-account-security.md) föreslår återautentiserat lösenordsbyte och bekräftat adressbyte.

2026-12-15 · [ADR 0034](decisions/0034-local-account-adapter.md) beskriver lokal utvärdering av Supabase Auth och privat profillagring. Extern drift är öppen.

2026-12-15 · [ADR 0033](decisions/0033-gallery-and-history.md) beskriver förslaget för galleriurval, ZIP och behörighetsstyrd rithistorik.

2026-12-15 · Robert godkände lokal server med PostgreSQL och återstartbara deadlines enligt [ADR 0031](decisions/0031-local-server.md), samt bortfall och öppet avslut enligt [ADR 0032](decisions/0032-session-results.md). Ingen extern drift godkändes.

2026-12-15 · [ADR 0030](decisions/0030-local-journal-snapshots.md) föreslår journalbaserade lokala snapshots med verifierad längd och hash.

2026-12-15 · [ADR 0029](decisions/0029-local-studio-projects.md) föreslår versionsmärkta lokala studioprojekt med IndexedDB och konfliktkontroll.

2026-12-15 · [ADR 0028](decisions/0028-local-journal-budget.md) beskriver förslaget för lokal journalbudgetvarning.

2026-12-15 · [ADR 0027](decisions/0027-local-stroke-checkpoints.md) beskriver förslaget för lokala streckutkast och ägarskydd.

2026-12-15 · [ADR 0026](decisions/0026-local-layer-translation.md) beskriver förslaget för lokal lagerförflyttning. Serversynk kräver separat versionsförhandling.

2026-12-15 · [ADR 0025](decisions/0025-local-composite-filters.md) beskriver förslaget för lokal helbildsfiltrering.

2026-12-15 · [ADR 0024](decisions/0024-local-layer-merge.md) beskriver förslaget för lokal lagersammanfogning.

2026-12-15 · [ADR 0023](decisions/0023-local-layer-transform.md) beskriver förslaget för lokal rotation och skalning av lager.

2026-12-15 · [ADR 0022](decisions/0022-local-neon-filter.md) beskriver förslaget för lokal neon.

2026-12-15 · [ADR 0021](decisions/0021-local-blur-filter.md) beskriver förslaget för lokal oskärpa.

2026-12-15 · [ADR 0020](decisions/0020-local-pixelate-filter.md) beskriver förslaget för lokal pixelkonst.

2026-12-15 · [ADR 0019](decisions/0019-local-vivid-filter.md) föreslår en deterministisk mättnadsökning för lokala starka färger.

2026-12-15 · [ADR 0018](decisions/0018-local-panel-layout.md) föreslår lokal panelordning och fördefinierade bredder.

2026-12-15 · [ADR 0017](decisions/0017-local-panel-preferences.md) föreslår lokal lagring av panelernas synlighet.

2026-12-15 · [ADR 0016](decisions/0016-local-layer-blending.md) föreslår lokal lagerblandning i engine 0.6. Serversynk är öppen.

2026-12-15 · [ADR 0015](decisions/0015-local-filter-removal.md) föreslår lokal borttagning av enskilda filter med befintligt index. Serversynk är öppen.

2026-12-15 · [ADR 0014](decisions/0014-local-contrast-filter.md) beskriver förslaget för lokal kontrast i engine 0.4. Serversynk är öppen.

2026-12-15 · [ADR 0013](decisions/0013-local-sepia-filter.md) beskriver förslaget för lokal sepia i engine 0.3. Server- och synkstöd är öppet.

2026-12-15 · Robert begränsar ritdokument till högst 10 lager. [ADR 0012](decisions/0012-ten-layer-limit.md) ersätter det tidigare mätmålet på 20 lager.

2026-12-13 · Robert godkände [fas 0](PHASE_0.md), ADR 0001–0005, kontrakt 0.1.0 och lokal bascommit. D01–D12 står kvar. Mätmål ska verifieras i fas 1 och senare. Drift och publicering kräver separat beslut.

2026-12-14 · Första filterprototypen avgränsas i [ADR 0007](decisions/0007-local-invert-filter.md): invert på ett enskilt olåst lager med tillfällig preview och journalförd commit. Det är ett tekniskt förslag för motorprovet och uppfyller inte D05.

2026-12-15 · Den lokala editorprototypen provar verktygsgenvägar och Ctrl/Cmd-historik enligt [ADR 0010](decisions/0010-editor-shortcuts.md). Mappningen är inte ett produktbeslut.

2026-12-15 · Kontrakt 0.2.0 och [ADR 0011](decisions/0011-local-grayscale-filter.md) inför engine 0.2 för lokal, journalförd gråskala. Ingen server- eller synkaktivering ingår.

## Beslutade funktioner från samtalet
| ID | Beslut |
| --- | --- |
| D01 | Spelplattform med separata privata rum och rumskod, flera spel. |
| D02 | Traditionell spelledare/Host, inga omröstningar om regler, dubbla Ready/Start för aktiva. |
| D03 | Rita & rösta, 3 min rita samma uppgift, betyg 1–10, turordning för motiv; reaktioner efter avslöjande och kategoripriser. |
| D04 | Alla 16 grundritverktyg; ritapplikationen får mest utvecklingstid. |
| D05 | Enkelt/avancerat läge, lager och förutbestämda filter. |
| D06 | Samma ritmotor med lokal respons, lokal återställning och realtid för liveåskådare. |
| D07 | Åskådarläge, välj vilken aktiva spelares bild man tittar på, möjlighet att delta socialt utan att rita. |
| D08 | Tre färdiga motiv och ett fjärde fritextalternativ. |
| D09 | Svenska/engelska från början. |
| D10 | Frivilliga profiler från första versionen, e-postbaserad lösenordsåterställning och ihågkomst på egen dator. |
| D11 | Ritstafetten med både gemensam och parallell variant, instruktion på 30 sek, fortsätt på befintlig rityta. |
| D12 | Monorepo och tydliga moduler; utvecklingsunderlag för flera Codexagenter i separata worktrees. |

## Förslag som bevarats (inte fastslagna som absoluta)
* Fristående ritstudio, ändra/ladda ner redigerbara teckningar, 1920×1080 canvas i spel och 100 historiksteg som mål. Det tidigare förslaget om 20 lager ersätts av beslutet om 10.
* Samtliga föreslagna ytterligare avancerade verktyg och filter, blandningslägen, panelanpassning, GIF, galleri, ZIP-export.
* 12 aktiva spelare; 500 tvåspråkiga motiv; 200 tecken i eget motiv; omblandning av motiv; tillåtna kategorier, profiler, personlig statistik/utmärkelser.
* Föreslagen tech stack React/TS/Vite/pnpm, Canvas 2D/WebGL, Supabase, IndexedDB, Vitest/Playwright, GitHub/Vercel. Verifiera aktuella möjligheter och välj efter prototyp. Fabric.js var tidigare förslag, ej låst.
* Åskådare får valfritt rösta/reagera; de får inte blockera spelet. Öppen rösttid, host kan stänga. Pauser och omedelbar livevisning med rimlig latens.
* Stafett med låsta tidigare lager eller redigerbar bild, stegvis avslöjande, ingen enskild vinnare som standard; frivillig slutomröstning i parallellt läge.
* Barnvänliga standardval; vuxenkategorier är avstängda som default.

## Ursprungliga frågor inför fas 0 (se ADR för aktuella beslut)
1. Backend som faktiskt kan garantera fasövergångar när ingen klient är aktiv, samt strategi för schemalagda deadlines. Supabase enbart Realtime räcker inte som auktoritativ motor. Utvärdera serverfunktion + en pålitlig worker/scheduler eller persistent backend.
2. Ritmotorval, minnesbudget, reproducerbarhet för verktyg och synk, snapshotstorlek, lagringskostnad. Native Canvas 2D som startkandidat.
3. Regler för aktiva som lämnar/återinträder och hur delade resultat redovisas rättvist. Föreslagen låst ursprunglig tävlingslista + separat deltagarstatus i GAME_RULES.
4. Hur mycket tidigare bild och instruktioner beskrivaren ser i parallell stafett. Föreslagen logik i GAME_RULES. Minsta antal, samtidig fas och turmappning ska testas.
5. Retention för gästrum, bilder, ritutkast, historik och permanenta profiler; villkor för barns användning och offentlig lansering.
6. Publikt produktnamn och domän, kostnadsgräns och var app/backend publiceras. Behåll arbetsnamnet lokalt.
7. Exakta versioner och beroenden samt hur sessionpersistens implementeras säkert. Commit av låsfil efter godkännande.
8. Exakta poängregler vid utebliven bild, antal röster eller pågående rollskifte och val av kategorier vid egen text. Förslag i GAME_RULES med acceptanstester.
9. Mobil layout, tillgänglighetsmål och avancerade verktygs omfattning före första release. Ingen av de 16 grundfunktionerna, lager/filter eller åskådarläget tas bort.
