# Privata profiler och inställningar

Fas 1, lokal migrering av två tabeller enligt ADR 0005. Kör från roten med installerade arbetsytepaket.

~~~powershell
pnpm exec biome lint --error-on-warnings supabase/tests
pnpm exec tsc -p supabase/tests
node --test supabase/tests/profiles.test.ts
~~~

TypeScript behåller strikt kontroll av provkoden. Endast testprojektet här använder skipLibCheck eftersom PGlite 0.6.3 refererar till externa Emscripten-typer som saknas i installationen.

## Datagräns

Skapa profil först och därefter preferenser i samma transaktion. Kontots ID hämtas från auth.uid(). Klientrollen authenticated får bara läsa sina egna rader och ange eller ändra nickname, locale, sound och drawing_mode. Synlighet är alltid privat och tidsstämplarna styrs av servern. Använd null för saknat smeknamn och utelämna då profile i PrivateProfile. Validera även med delade scheman i adaptern. SQL och TypeScript räknar Unicode-tecken olika. Avatar och panelinställningar väntar på separata kontrakt för lagring och åtkomst.

RLS kräver att is_anonymous i auth.jwt() är det booleska värdet false. Rollen anon saknar tabellrättigheter. Värdrollen tillför ingen åtkomst. Kontoradering via betrodd administration kaskadraderar bara de tillhörande raderna i dessa två tabeller. Ingen klient får radera. Se Supabase om [RLS och Auth](https://supabase.com/docs/guides/database/postgres/row-level-security), [kolumnrättigheter](https://supabase.com/docs/guides/database/postgres/column-level-security) och [profilrelationer](https://supabase.com/docs/guides/auth/managing-user-data).

## Provets gränser och återställning

Testet skapar en ny [PGlite](https://pglite.dev/docs/) i minnet med simulerade Auth-funktioner, användare och roller. Före migrering får rollerna breda standardrättigheter till nya tabeller. Efter migrering körs behörighetsfallen utan ägarprivilegier. Testet stänger databasen efter varje körning. Vid fel kan den byggas från tomt tillstånd genom att upprepa kommandot. Ingen anslutning görs till en befintlig databas.

Detta delprov av A04, SEC01 och SEC04 behöver upprepas på lokal Supabase med riktiga testidentiteter, signerade JWT, PostgREST och faktisk rollkonfiguration. Testa också utloggning och förfallna sessioner där. Före annan driftsättning krävs separat granskning av återställningsplan, övriga profiluppgifter och gallring. Inga driftändringar ingår.
