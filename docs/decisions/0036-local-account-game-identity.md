# ADR 0036 · Kontoidentitet i lokala spelrum

**FÖRSLAG**, 2026-12-15. Använd verifierade lokala konton som en separat identitet i spelservern. Gäster kan fortsätta spela utan konto.

## Lösning och konsekvenser

* Spelservern utfärdar en ogenomskinlig spelreferens efter verifiering av den inloggade kontosessionen. Referensen binds till sessionen på servern och kontrolleras mot den vid varje spelanrop. Utloggning och återkallade kontosessioner spärrar även spelreferensen.
* Gästidentiteter behåller sina tidigare identifierare. Kontoidentiteter har ett separat namnutrymme i medlemskapet. Klienten kan inte välja konto-ID eller tilldela sig medlemskap.
* Webbservern förmedlar spelreferensen i en krypterad HttpOnly-kaka. Byte av konto eller övergång från gäst till konto skapar en ny spelkontext. Inloggning med samma konto kan återanvända befintlig spelkontext när servern fortfarande godkänner den.
* Gästdata länkas inte automatiskt till konton. Ett säkert uppgraderingsflöde behöver ett eget beslut och prov av dubbla försök och felaktigt ägarskap.
* Sessionsvalvet och spelreferenserna är processlokala. Serveromstart kräver ny inloggning. Ändringar hos Auth utanför Jackbox kontrolleras när kontosessionen återupptas, inte vid varje spelanrop. För flera serverprocesser eller extern drift behövs en gemensam återkallningsmekanism och ny säkerhetsgranskning.

## Alternativ

Enbart ett signerat, långlivat kontotoken skulle kunna fortsätta fungera efter utloggning. Direkt användning av klientens konto-ID ger ingen verifierad identitet. Båda alternativen avvisas för den lokala integrationen.

## Underlag

* [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser) verifierar användaren genom ett nätverksanrop.
* [Supabase signOut](https://supabase.com/docs/reference/javascript/auth-signout) beskriver giltighetstiden för redan utfärdade åtkomsttoken.
