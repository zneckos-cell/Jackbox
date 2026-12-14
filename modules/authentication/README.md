# Autentisering · fas 1

Lokal testdubbel för AuthGateway enligt ADR 0005. Anropa createAuthFixture(clock) från @jackbox/authentication/testing med FakeClock från @jackbox/types/testing. Funktionen returnerar en fabrik för simulerade enheter. Varje enhet har gateway och restartBrowser(). Enheterna i samma scenario delar ett fiktivt konto. Gäster är separata.

Använd enbart signIn("", "", remember) i tester. Verkliga uppgifter avvisas. Utan ihågkomst försvinner sessionen vid simulerad omstart eller efter 12 timmar, även för gäster. Med ihågkomst gäller 30 dagar. signOut("all") från ett aktivt konto återkallar samma kontos sessioner i scenariot. Ingen lagring, webbanslutning eller verklig autentisering sker. Utan injicerad testbrevlåda avvisas registrering och återställning. Gästuppgradering avvisas alltid. Inloggning överför ingen gästdata.

Kör från projektroten efter installation.

~~~powershell
pnpm build
pnpm --filter @jackbox/authentication run check:module
~~~

Testerna täcker delar av A01, A02 och A03 samt att outvecklade flöden avvisas. Verklig sessionshantering, kontoflöden, profiler och databasbehörigheter behöver separat verifiering.

## Lokal testbrevlåda

Enbart för tester i samma process. Skapa ett scenario med createAuthFixture(clock, { registered: false, deliver: message => messages.push(message) }). Använd en tom lista av typen FixtureMessage[] och en synkron mottagare. Välj registered true för ett redan verifierat testkonto.

* signUp("", "") lämnar ett verify-meddelande till testbrevlådan. Anropa message.complete() för att simulera verifieringen. Detta öppnar ingen session och behåller den befintliga gästen.
* resetPassword("") för ett verifierat testkonto ger ett reset-meddelande. En annan adress eller ett overifierat konto ger samma tomma svar utan leverans. Slutförd återställning avslutar kontots aktiva sessioner i detta scenario.
* Bara den senaste leveransen kan slutföras och bara en gång före 15 minuter på testklockan. Tidsgränsen är ett lokalt testvärde. Misslyckad leverans ger fixtureDeliveryFailed och spärrar meddelandet.

complete() finns bara i testdubbeln. Varken verkliga länkar, e-postutskick eller byte av lösenord ingår. AuthGateway saknar kontrakt för att slutföra dessa steg mot en riktig tjänst.
