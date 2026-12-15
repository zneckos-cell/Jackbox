# Lokal server

Serverlagret lagrar rum, sessioner, kvitton, händelser och deadlinejobb i PostgreSQL. Transaktioner låser rummet eller sessionen före kontroll av aktuell behörighet. Jobb hämtas med en återtagbar reservation och kontrolleras mot fasrevisionen innan de körs.

## Lokal drift

Använd en separat lokal PostgreSQL-databas. Sätt `DATABASE_URL` till dess anslutningssträng och `JACKBOX_GUEST_SECRET` till en slumpmässig hemlighet på minst 32 byte. Hemligheten måste bevaras mellan omstarter för att befintliga gästtoken ska fungera. Skriv aldrig värdena i Git eller loggar.

Bygg med `pnpm --filter @jackbox/server run build`. Kör sedan `node apps/server/dist/src/main.js --migrate` mot den avsedda lokala databasen och starta med `pnpm --filter @jackbox/server start`. Servern lyssnar på loopback, som standard port 3001. Ingen extern drift konfigureras här.

## Prov

`pnpm --filter @jackbox/server run check:module` kör lint, typkontroll, bygge och tester. SQL-proven använder isolerad PGlite. De verifierar SQL, kvitton och återställning men ersätter inte samtidighetsprov med separata PostgreSQL-anslutningar. HTTP-proven kontrollerar gästtoken och avvisade anrop.

API:t använder serverutfärdade signerade gästtoken. Speladaptrarna, ritlagringen och deadline-workern är anslutna i huvudprocessen. Privata bilder hämtas via behörighetskontrollerade anrop. Databasschemat tillämpas uttryckligen med migrationskommandot. Ingen extern drift är konfigurerad.

Under gallerifasen kan deltagare hämta hela sessionens bilder som ZIP. Exporten kontrollerar medlemskap och omfattar högst 2048 bilder och 64 MiB. Ett aktivt galleriurval påverkar inte exporten.
