# ADR 0034 · Lokal utvärdering av kontoadapter

**FÖRSLAG**, 2026-12-15. Utvärdera Supabase Auth med SDK 2.120.0 i en loopback-begränsad adapter och mockad HTTP. Ingen driftleverantör eller extern tjänst väljs genom detta prov.

## Bakgrund

Konton är frivilliga. Befintliga profilregler och SQL-migrationen skiljer verifierade konton från gäster. Gästspel fortsätter med sin separata serveridentitet. En profil får bara nås efter verifierad kontoidentitet.

## Alternativ och konsekvenser

* Supabase Auth har stöd för e-post, lösenord och PKCE. Servern behöver skyddad sessionslagring, separata verifierare för samtidiga flöden och en säker återgång för verifiering och lösenordsbyte. SDK:ns lagrade session är inte i sig ett identitetsbevis.
* En annan etablerad autentiseringstjänst kan uppfylla samma kontrakt. Den kräver en egen adapter och verifierade återkallnings- och e-postflöden.
* Lokal PostgreSQL-lagring för privata profiler använder en betrodd serverpool och verifierad kontoidentitet. Migrationen måste finnas i samma databas. Avatarreferenser avvisas tills lagring för dem finns.

Samordnaren utökar `AuthGateway` i 0.18.0 med `completeVerification` och `completePasswordReset`. Den lokala HTTP-gränsen binder koden till ett kortlivat engångsflöde och privat PKCE-lager. Separata HttpOnly-kakor bär opaka referenser. Webbens återgång använder en särskild sida och tar bort koden från adressfältet. Metoderna skapar ingen bestående webbsession. Ingen automatisk gästlänkning aktiveras.

Valvet lever i en process och töms vid omstart. Ihågkomst gäller därför högst 30 dagar och endast så länge processen och sessionen finns kvar. Vid global utloggning spärras lokala sessioner även vid leverantörsfel. Ett misslyckat leverantörsanrop rapporteras fortfarande. Flera processer och beständig sessionslagring kräver en ny lösning före extern drift.

## Källor

* [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [kodutbyte](https://supabase.com/docs/reference/javascript/auth-exchangecodeforsession) och [lösenordsåterställning](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail).
* [Verifiering med getUser](https://supabase.com/docs/reference/javascript/auth-getuser), [sessionsbegränsning](https://supabase.com/docs/reference/javascript/auth-getsession) och [utloggningsomfång](https://supabase.com/docs/guides/auth/signout).
* [Lokal e-postprovning](https://supabase.com/docs/guides/auth/testing-auth-flows). Riktiga e-postlänkar kräver en separat lokal Auth-miljö.
