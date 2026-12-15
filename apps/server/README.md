# Lokal server

## Valbara lokala konton

Starta Docker Desktop och kör `.\scripts\Start-LocalAccounts.ps1` från projektroten. Startaren öppnar en lokal Jackbox-miljö och visar adressen till kontosidan. Avsluta med Ctrl+C. Supabase startas och stoppas av startaren om den inte redan kördes. Lokala datavolymer bevaras. Första starten kan hämta containerbilder. Inget molnprojekt länkas.

Lokala registreringsmeddelanden fångas i Mailpit på [http://127.0.0.1:55324](http://127.0.0.1:55324) medan Supabase körs. Använd en testadress och öppna länken i samma webbläsarprofil. CLI-nycklar hämtas till processminnet av startaren.

För automatiska prov, kör `.\scripts\Test-LocalAccounts.ps1` när lokal Supabase körs. Lägg till `-Browser` när även Jackbox körs på port 4173. Provet skapar och raderar enbart slumpmässigt namngivna testkonton.

Kontointegrationen är avstängd som standard. För en separat lokal Supabase Auth-miljö krävs samtliga miljövariabler nedan i både serverns och webbens processmiljö där de är relevanta. Webbprocessen behöver endast ursprunget och API-adressen.

* `JACKBOX_ACCOUNT_ORIGIN` anger webbens exakta loopback-ursprung, exempelvis `http://127.0.0.1:4173`.
* `JACKBOX_ACCOUNT_DATABASE_URL` pekar på den lokala Supabase-databasen med `auth.users` och profilmigrationen i `supabase/migrations/20261214000100_private_profiles.sql`. Använd en betrodd serverroll med nödvändiga rättigheter. Kör migrationen uttryckligen mot rätt testdatabas.
* `JACKBOX_SUPABASE_URL` anger den lokala Auth-gatewayens loopback-ursprung.
* `JACKBOX_SUPABASE_PUBLISHABLE_KEY` anger den lokala miljöns publicerbara nyckel. Lägg aldrig nycklar eller anslutningssträngar i Git eller loggar.

Konfigurera Auths tillåtna omdirigeringar för `/accounts/callback` med flödesparametern `verification`, `reset` eller `email-change` på webbens ursprung. E-post måste fångas i den lokala testmiljön. Öppna länken i samma webbläsarprofil som startade flödet inom 15 minuter. Vid adressbyte måste samma kontosession vara inloggad. Webbens kontosida finns på `/accounts/sv` och `/accounts/en`. Logga in och välj länken till spelrummen för att spela med kontot. Gäster spelar med separat identitet tills en överföring bekräftas.

På kontosidan kan gästen förhandsvisa och överföra avslutad historik och egna teckningar. Samma webbläsarprofil och en aktiv kontosession krävs. Pågående spel, motstridigt medlemskap och historik med osäkert ägarskap blockerar överföringen. Efter överföring spärras gästreferensen. Kontots historik är skrivskyddad. Se [ADR 0038](../../docs/decisions/0038-explicit-guest-upgrade.md).

Sessionsvalvet är processlokalt. Om servern startas om behöver kontot logga in igen även om ihågkomst valdes. Lokal utloggning och lösenordsbyte spärrar även kontots spelreferens. Ingen miljö startas eller migreras automatiskt. Se [ADR 0034](../../docs/decisions/0034-local-account-adapter.md) och [ADR 0036](../../docs/decisions/0036-local-account-game-identity.md).

Gästutfärdande och rumsanslutningar har separata processlokala gränser på 120 respektive 30 försök per minut och socketadress. Vid gränsen svarar API:t med 429 och `Retry-After`. Vidarebefordrade IP-rubriker används inte. Gränserna gäller loopback-prototypen och behöver omprövas för flera processer eller extern drift. Se [OWASP:s vägledning](https://cheatsheetseries.owasp.org/cheatsheets/Nodejs_Security_Cheat_Sheet.html).

Serverlagret lagrar rum, sessioner, kvitton, händelser och deadlinejobb i PostgreSQL. Transaktioner låser rummet eller sessionen före kontroll av aktuell behörighet. Jobb hämtas med en återtagbar reservation och kontrolleras mot fasrevisionen innan de körs.

## Lokal drift

Använd en separat lokal PostgreSQL-databas. Sätt `DATABASE_URL` till dess anslutningssträng och `JACKBOX_GUEST_SECRET` till en slumpmässig hemlighet på minst 32 byte. Hemligheten måste bevaras mellan omstarter för att befintliga gästtoken ska fungera. Skriv aldrig värdena i Git eller loggar.

Bygg med `pnpm --filter @jackbox/server run build`. Kör sedan `node apps/server/dist/src/main.js --migrate` mot den avsedda lokala databasen och starta med `pnpm --filter @jackbox/server start`. Servern lyssnar på loopback, som standard port 3001. Ingen extern drift konfigureras här.

## Prov

`pnpm --filter @jackbox/server run check:module` kör lint, typkontroll, bygge och tester. SQL-proven använder isolerad PGlite. De verifierar SQL, kvitton och återställning men ersätter inte samtidighetsprov med separata PostgreSQL-anslutningar. HTTP-proven kontrollerar gästtoken och avvisade anrop.

API:t använder serverutfärdade signerade gästtoken. Speladaptrarna, ritlagringen och deadline-workern är anslutna i huvudprocessen. Privata bilder hämtas via behörighetskontrollerade anrop. Databasschemat tillämpas uttryckligen med migrationskommandot. Ingen extern drift är konfigurerad.

Under gallerifasen kan deltagare hämta hela sessionens bilder som ZIP. Exporten kontrollerar medlemskap och omfattar högst 2048 bilder och 64 MiB. Ett aktivt galleriurval påverkar inte exporten.
