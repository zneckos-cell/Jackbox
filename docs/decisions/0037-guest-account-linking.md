# ADR 0037 · Förslag för gästuppgradering

**ÖPPET**, 2026-12-15. Robert behöver välja om en gäst ska kunna länka sin tidigare historik till ett konto. Ingen länkning är aktiverad.

## Föreslagen användarupplevelse

Erbjud en uttrycklig åtgärd efter inloggning i samma webbläsarprofil som gästen använder. Visa vilken historik och vilka teckningar som flyttas och be om bekräftelse. Om kontot redan har deltagit i samma rum ska länkningen avvisas tills en regel för konflikten har beslutats.

## Säkerhetsvillkor

Servern måste verifiera både gästens spelreferens och den aktiva kontosessionen. Klientens angivna ID räcker inte. Ägarbytet behöver vara atomärt och tåla återförsök utan dubblering. En använd gästref måste spärras för fortsatt åtkomst efter lyckad överföring. Testa fel konto, utgången referens, parallella försök och avbruten transaktion. Bevara spelar-ID och ritningarnas ursprungliga uppdragsägare där det krävs för historik och pågående spel.

## Alternativ

Att behålla gästen separat undviker överföring och lämnar historiken på den lokala gästreferensen. Att länka enbart avslutade sessioner förenklar pågående spel, men kräver ett beslut om gästens åtkomst till resten. Länkning mitt i ett spel kräver ytterligare regler för medlemskap och återanslutning.

## Nästa beslut

Välj fortsatt separat gästspel eller uttrycklig länkning. Vid länkning behöver omfattningen för historik och pågående rum fastställas före implementation.
