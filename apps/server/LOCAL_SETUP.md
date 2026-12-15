# Lokal Windows-start

Startaren använder ett eget PostgreSQL-kluster och startar API och webbförhandsvisning på lediga loopback-portar. Ingen Windows-tjänst installeras. Stäng startaren med Ctrl+C när du är klar.

## Förutsättningar

Installera projektets stödda Node.js och pnpm enligt rotens README och installera låsta beroenden där. Startaren installerar inga paket.

Hämta vid behov [EDB:s officiella Windows-binärer](https://www.enterprisedb.com/download-postgresql-binaries). Den verifierade versionen är PostgreSQL 17.12, filen `postgresql-17.12-4-windows-x64-binaries.zip`. [Publicerad SHA-256](https://get.enterprisedb.com/postgresql/postgresql-17.12-4-windows-x64-binaries.zip.sha256) är `a8cc32b7b87f849fe02f53a07a08f5f3fea1941bd607d347f1454e0502806a08`.

Placera arkivet i `apps/server/build/pg-local/` och packa upp till `apps/server/build/pg-local/binaries/` så att `binaries/pgsql/bin/postgres.exe` finns. Byggmappen ignoreras av Git. Startaren kontrollerar arkivets checksumma och jämför binära filer i bin- och lib-katalogerna med arkivet.

Alternativt anger du `JACKBOX_PG_BIN` till bin-katalogen för en egen betrodd PostgreSQL-installation. Denna katalog verifieras inte mot EDB-arkivet.

## Starta

Kör från projektroten i PowerShell.

```powershell
.\scripts\Start-LocalGame.ps1
```

För redan byggda paket kan du använda `-SkipBuild`. Startaren visar den lokala webbadressen när API och webb svarar. För att spela med två lokala gäster, använd separata webbläsarprofiler eller privata fönster med separata cookies.

För ett tidsbegränsat startprov kan du lägga till `-SkipBuild -RunSeconds 3`. Startaren stoppar då sina processer efter tre sekunder.

## Lagring och avstängning

Kluster och startarens filer finns i `apps/server/build/local-game/`. Databasen använder SCRAM och lyssnar endast på 127.0.0.1. Databaslösenord samt gäst- och webbhemligheter genereras lokalt och skyddas med Windows DPAPI för aktuell användare. En tillfällig lösenordsfil används under initdb och tas bort i finally. Flytta inte hemlighetsfilen mellan användare eller datorer.

Startaren stoppar bara sina egna Node-processer och sitt eget kluster. Om klustret redan körs avbryts starten. Efter en abrupt systemavstängning kan ett kvarvarande kluster behöva granskas manuellt. Radera inte datakatalogen om du vill behålla lokala rum.

Vid ofullständig initiering eller förlorad DPAPI-åtkomst avbryter startaren. Säkerhetskopiera lokala data innan du väljer att arkivera eller återställa utvecklingskatalogen.
