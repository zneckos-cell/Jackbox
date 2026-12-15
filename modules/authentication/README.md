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

Enbart för tester i samma process. Skapa ett scenario med createAuthFixture(clock, { registered: false, deliver: message => messages.push(message) }). Använd en tom lista av typen FixtureMessage[]. Mottagaren kan även returnera ett löfte. Meddelandet kan slutföras först när leveransen har lyckats. Välj registered true för ett redan verifierat testkonto.

* signUp("", "") lämnar ett verify-meddelande till testbrevlådan. Anropa message.complete() för att simulera verifieringen. Detta öppnar ingen session och behåller den befintliga gästen.
* resetPassword("") för ett verifierat testkonto ger ett reset-meddelande. En annan adress eller ett overifierat konto ger samma tomma svar utan leverans. Slutförd återställning avslutar kontots aktiva sessioner i detta scenario.
* Bara den senaste leveransen kan slutföras och bara en gång före 15 minuter på testklockan. Tidsgränsen är ett lokalt testvärde. Misslyckad synkron eller asynkron leverans ger fixtureDeliveryFailed och spärrar meddelandet. Ett äldre leveransfel spärrar inte ett nyare meddelande.

Testdubbeln erbjuder även engångskoder till `completeVerification` och `completePasswordReset`. Dessa kontrollerar syfte och giltighet. Inga verkliga länkar eller lösenord används.

## Lokal Supabase-adapter

`createLocalSupabaseAuth` använder Supabase JS 2.120.0 med PKCE. Både tjänsteadress och callback måste vara loopback. `fetch` injiceras och får bara anropa tjänstens origin. Inga externa tjänster konfigureras av modulen. Tester använder SDK:n med simulerade HTTP-svar.

Anroparen tillhandahåller privat serverlagring per begärt flöde, en funktion för sessionens livslängd och en separat gäststart. Lagra SDK-session och PKCE-verifierare skyddat på servern. Rotera den opaka sessionsreferensen vid inloggning och använd Secure, HttpOnly, SameSite=Lax och CSRF-skydd vid HTTP-integrationen. Överlappande verifierings- och återställningsflöden behöver separata lager. PKCE kräver samma webbläsare och enhet som startade flödet.

Adaptern verifierar kontot med `getUser` och kräver bekräftad e-post och en icke-anonym identitet. Gästlänkning nekas. Utloggning rensar lokal lagring även vid leverantörsfel och rapporterar då felet. Servern behöver dessutom spärra egna sessioner omedelbart vid global utloggning.

`completeVerification` och `completePasswordReset` byter koden mot en session. Återställning kräver SDK:ns recovery-markering och använder `updateUser`. Efter lösenordsbyte begärs global utloggning. `onPasswordReset` anropas direkt efter lyckat byte så att serverns egna sessioner kan spärras även om leverantörens utloggning misslyckas. Serverintegrationen måste tillhandahålla callbacken för att uppfylla detta krav.

Servern måste binda callbackkoden till ett privat engångslager med rätt PKCE-verifierare och flödessyfte. SDK:ns redirectType hämtas från verifierarlagret. Förbruka lagret atomärt och kontrollera utgångstid. Verklig e-postleverans, återställningslänk och sessioner mot lokal Supabase Auth är ännu inte verifierade. Se [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) och [serverguide](https://supabase.com/docs/guides/auth/server-side/advanced-guide).

## Kontosäkerhet

Adaptern stöder lösenordsbyte och adressbyte efter separat verifiering av nuvarande lösenord. Lösenordsbyte kräver `onPasswordReset` för återkallning av lokala sessioner. Adressbyte kräver en väntande sessionsbunden PKCE-bekräftelse. Servern ansvarar för tidsgräns, engångsanvändning och kontroll av kontoägaren. Se [ADR 0035](../../docs/decisions/0035-local-account-security.md).
