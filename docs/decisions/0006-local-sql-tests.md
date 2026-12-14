# ADR 0006 · Lokal verifiering av SQL

Status 2026-12-14. Vald testmiljö för det första profilschemat.

Fas 1 behöver köra migrationen och kontrollera åtkomst med riktiga SQL-roller. Utvecklingsdatorn har varken lokal Supabase, Docker eller en tillgänglig PostgreSQL-installation.

PGlite 0.6.3 kör PostgreSQL i minnet via Node. Det används enbart i tester och startar ingen tjänst. SQL-provet skapar syntetiska roller och simulerar `auth.uid()` och `auth.jwt()`. Det tillämpar migrationsfilen och provar tabellvillkor, kolumnrättigheter och radbehörighet. [PGlites dokumentation](https://pglite.dev/docs/)

En full lokal Supabase-miljö är nästa verifieringsnivå för API-lagret. Där behöver samma behörigheter provas med riktiga testidentiteter och signerade sessioner från den lokala Auth-tjänsten, samt lokal e-post för registrering och återställning. [Supabase lokal utveckling](https://supabase.com/docs/guides/local-development)
