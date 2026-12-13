# ADR 0005 · Identitet, integritet och drift

2026-12-13 · Godkänt av Robert för fas 0 Frivilliga konton från första användbara versionen, likvärdigt gästspel, privata profiler, verifiering, återställning och valbar ihågkomst är BESLUTADE. Inga tjänster har skapats.

## Identitet och åtkomst

Föreslår en serveradapter framför etablerad e-postautentisering, med Supabase Auth som kandidat. Krypterad trafik, privat serverlagring av leverantörens session, opak slumpad referens i `__Host-`-cookie med Secure, HttpOnly, SameSite=Lax och Path=/, utan Domain. Verifiera ursprung, CSRF-skydd och behörighet vid ändringar. Kontrollera även ursprung och session vid anslutning för livevisning. Rotera ID vid inloggning och uppgradering, begränsa försök och lagra inga lösenord, hemligheter eller sessioner i URL, speldata eller loggar.

* Utan kryss används sessionscookie utan Max-Age/Expires. Föreslagen servergräns är 12 timmar. Webbläsare kan återställa sessioner. Förklara delad dator och erbjud tydlig utloggning. Med kryss föreslås högst 30 dagar på egen dator med återkallelse. Testa utloggning lokalt och från övriga enheter. Spärra serversessionen direkt trots eventuellt giltig åtkomsttoken.
* Gäster får egen verifierad serversession. Medlemskap knyts till stabilt PlayerId per rum. Rumskod och namn räcker aldrig för att återta en plats. Gästuppgradering kräver bevis på aktuell gästsession och verifierat konto i en idempotent transaktion. Vid konflikt behåll data separata.
* Alternativet klientstyrd SDK-session förenklar direkta tjänsteanrop men kräver annan modell för tokens, återkallelse och realtidsåtkomst. Före implementation ska auth-ägaren verifiera vald SDK-version, resetlänkar, uppdatering av session och lokala testflöden. Inget SDK eller tjänst är valt för drift.
* RLS för exponerade tabeller. Inga generella klienträttigheter till rå spelstatus, ritningar, jämförelseunderlag eller privata profiler. Testa matrisen i [DATABASE](../DATABASE.md) separat även för serveranrop.

## Förslag till gallring

Tillfälligt rum, galleri, medlemskap och tillhörande data upphör efter 24 timmars inaktivitet. Servern avslutar åtkomst vid utgång. Ett dagligt jobb tar bort oberoende objekt, journaler, kvitton och filer efter kontroll av referenser och pågående jobb. Erbjud export innan rummet försvinner. Rensa lokala tävlingsutkast vid utloggning på delad enhet eller vid nästa öppning efter utgång, med tydlig varning för osynkade ändringar. Lokala studioprojekt hanteras separat av användaren.

Spara privata kontoinställningar tills konto raderas. Beständigt galleri kräver eget aktivt val och beslutad hantering av andras bidrag. Utred export, radering, anonymisering av delade verk, backupfrist och barns användning innan lagring och lansering. Längre lagring förenklar återbesök men ökar mängden känsligt material och kostnaden. Ingen juridisk bedömning har gjorts.

## Budget och kapacitet

Förslag om **0 kr i ny månadskostnad under lokala prov**. Ingen hostingleverantör, domän eller kostnad för drift har godkänts. Jämför senare en alltid aktiv server med databas mot uppdelad statisk webb, server och hanterad lagring. Begär offert för worker, trafik, e-post, databas, lagring och backup före val. Kräv kostnadstak eller stopp för nya rum innan kvoten tar slut, med tid för pågående rum att avslutas.

`pnpm test:performance` beräknar ett belastningsfall. Varje ritare skickar tio batcher per sekund i 180 sekunder. Fyra åskådare får var sin ström. Antal rundor är lika med antal aktiva. Modellen räknar ett inkommande meddelande per ritare och ett utgående per tittare i varje batch. Ingen extra mottagare, omleverans, styrtrafik eller närvaro ingår.

| Ritare | Meddelanden/s | Meddelanden/session | Finaler vid antagna 1 MiB/st |
| --- | --- | --- | --- |
| 2 | 60 | 21 600 | 4 MiB |
| 5 | 90 | 81 000 | 25 MiB |
| 12 | 160 | 345 600 | 144 MiB |

Som jämförelse visade Supabase Free vid granskningen 100 meddelanden/s, 200 samtidiga anslutningar, 2 miljoner meddelanden/månad, 1 GB fillagring och 5 GB utgående trafik utöver separat cachekvot. Tolvspelarfallet överskrider takten redan i exemplet om allt går via Broadcast. Om bara bevakade bilder distribueras minskar trafiken. I en separat serverkanal gäller dess egna villkor. Även hämtning av 144 finaler en gång vardera till 16 deltagare skulle i exemplet motsvara 2 304 MiB före cache, utkast, stafettsteg och återförsök. Inga antaganden om verklig kompression eller gratis drift.

Verifiera A01–A05 och SEC01–SEC04 lokalt, mät trafik och samtidighet enligt [TESTING](../TESTING.md) och kontrollera aktuella villkor igen före driftbeslut.

## Källor granskade 2026-12-13

* [Supabase Auth-sessioner](https://supabase.com/docs/guides/auth/sessions), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [OWASP om sessioner](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) och [MDN om sessionsåterställning](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie).
* [Paketen och kvoterna](https://supabase.com/pricing), [realtidsgränser](https://supabase.com/docs/guides/realtime/limits) och [hur meddelanden räknas](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages).
