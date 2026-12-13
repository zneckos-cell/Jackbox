# ADR 0001 · Lokal utvecklingsmiljö

2026-12-13 · BESLUTAT av Robert att lägga in lokal grund med pnpm, strikt TypeScript, validerade kontrakt, tester, CI-konfiguration och granskade paket från npm. Godkänt av Robert för fas 0.

## Val och alternativ

Behåll de 18 privata paketen. Bygg först `@jackbox/types`. Bibliotekets separata ingång för ritning håller spel, autentisering, UI och nätverk utanför motorn. Endast `/testing` ger tillgång till testdubblar. Andra moduler lägger till `workspace:*` via samordnaren när de börjar använda kontraktet.

| Verktyg | Prövad version | Skäl |
| --- | --- | --- |
| Node.js | 26.13.1 samt 24.24.0 | Terminal och pnpm använder olika versioner på utvecklingsdatorn. Båda kör TypeScript-tester med `node:test`. |
| pnpm | 11.25.0 | Befintlig arbetsyta och en gemensam låsfil. |
| typescript, @types/node | 6.0.3, 26.6.12 | Separat strikt typkontroll och ESM-bygge med deklarationer. Använd API som finns i båda körmiljöerna. |
| zod | 4.6.7 | En schemadefinition för validering vid körning och härledning av typer. Enda körberoendet i kontraktspaketet. |
| @biomejs/biome | 2.6.11 | Lint med fel även vid varning, genererad kod undantas. |
| playwright-core | 1.62.1 | Isolerat Canvas-prov i redan installerad Edge på Windows eller Chrome på övriga system. Ingen automatisk hämtning av webbläsare. |

Kontrollerade paketens namn, versioner, källrepo, licens, angivna motorer och beroenden i npm. Låsfilen innehåller också `undici-types` och plattformsbinärer för Biome. Installationsskript är avstängda vid de dokumenterade installationerna. Detta är ingen fullständig säkerhetsrevision.

Valde Node-testning före Vitest för kontraktsprovet. React, Vite, Vitest och eventuellt SDK för tjänster kan utvärderas och versionslåsas när det finns en godkänd konsument. Det håller provet litet men säger inget om framtida paketstorlek i webben. Mät särskilt kostnaden för schemaimport i ritmotorn. Kompilera och kontrollera publika ingångar inför integration.

## Verifiering

Kör kommandona i [TESTING](../TESTING.md). Arbetsflödet för GitHub Actions har läsbehörighet, låsta åtgärdsrevisioner, ingen sparad Git-inloggning och två Node-versioner. Det kör `pnpm check`. Canvas-provet körs separat. Ingen publicering eller fjärrkörning ingår i detta beslut.

Underlag granskat 2026-12-13 enligt [Node om TypeScript](https://nodejs.org/api/typescript.html), [Node-testning](https://nodejs.org/api/test.html), [pnpm install](https://pnpm.io/cli/install), [Zod](https://zod.dev/api), [Biome](https://biomejs.dev/installation/quick-start/), [Playwright](https://playwright.dev/docs/browsers) och [setup-node](https://github.com/actions/setup-node).
