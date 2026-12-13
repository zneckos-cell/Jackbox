# Autentisering · fas 1

Lokal testdubbel för AuthGateway enligt ADR 0005. Anropa createAuthFixture(clock) från @jackbox/authentication/testing med FakeClock från @jackbox/types/testing. Funktionen returnerar en fabrik för simulerade enheter. Varje enhet har gateway och restartBrowser(). Enheterna i samma scenario delar ett fiktivt konto. Gäster är separata.

Använd enbart signIn("", "", remember) i tester. Verkliga uppgifter avvisas. Utan ihågkomst försvinner sessionen vid simulerad omstart eller efter 12 timmar, även för gäster. Med ihågkomst gäller 30 dagar. signOut("all") från ett aktivt konto återkallar samma kontos sessioner i scenariot. Ingen lagring, webbanslutning eller verklig autentisering sker. Registrering, återställning och gästuppgradering avvisas uttryckligen. Inloggning överför ingen gästdata.

Kör från projektroten efter installation.

~~~powershell
pnpm build
pnpm --filter @jackbox/authentication run check:module
~~~

Testerna täcker delar av A01 och A03 samt att outvecklade flöden avvisas. Verklig sessionshantering, kontoflöden, profiler och databasbehörigheter behöver separat verifiering.
