# ADR 0040 · Plan för kontoexport och radering

**FÖRSLAG**, 2026-12-15. Planen beskriver lokala verifieringssteg. Lagringstider och hantering av delade verk behöver Roberts beslut före radering eller automatisk städning.

## Nuvarande data

* Supabase Auth hanterar identitet och sessioner. Profil och inställningar finns i `profiles` och `user_preferences` med ägarstyrd åtkomst.
* Spelserverns `jb_rooms`, `jb_sessions`, kvitton, händelser och närvaro innehåller flera deltagares uppgifter. Ritjournaler och frysta bilder finns i `jb_drawings`. En stafettbild kan innehålla flera deltagares bidrag.
* `jb_guest_links` och `jb_account_history` knyter verifierade gäster och spelaridentifierare till kontot. Konton som spelat direkt måste också omfattas av en framtida export.
* Lokala studioprojekt ligger i webbläsarens lagring. Servern kan inte exportera eller radera dem på andra enheter.
* Direkt kontospel behöver härledas via kontots aktör och medlemskap. Bildägaren är ett spelar-ID och kan ha bidragit till en gemensam bild.

## Föreslagen export

1. Verifiera aktiv kontosession och begär återautentisering för en fullständig export. Härled konto-ID på servern.
2. Skapa ett versionsmärkt manifest med profil, inställningar, egna spelreferenser, egna bidrag och tillåtna frysta bilder. Kartlägg både direkt deltagande och överförd gästattribution.
3. Granska delade verk separat. Visa vilka bilder som innehåller gemensamma bidrag och undanta andra spelares privata uppgifter, tokens, interna kvitton och sessionshemligheter. Begränsa storlek och antal samtidiga exporter.
4. Prova två konton, gästöverföring, stafett, avbruten export och upprepade hämtningar i en isolerad databas. Verifiera att exporten saknar andra kontons privata data.

Exportera inte hela journaler eller frysta stafettbilder utifrån ägarskap ensamt. Äldre data utan tillräcklig information om bidragens ursprung behöver granskas separat.

## Föreslagen radering

1. Visa omfattning och konsekvenser, kräv återautentisering och uttrycklig bekräftelse. Spärra lokala sessioner och nya spelreferenser innan arbetet påbörjas.
2. För en beständig raderingsjournal med status och återförsök. Hantera profil, preferenser, länkar, medlemskap och egna bidrag. Undvik att radera gemensamma bilder eller bryta andra spelares referenser utan beslutad policy.
3. Avsluta Auth-kontot via en betrodd server och verifiera att gamla referenser inte längre ger åtkomst. Supabase beskriver att redan utfärdade JWT kan vara giltiga till sin utgång och att Storage-ägarskap kan hindra kontoradering.
4. Prova avbrott mellan steg, dubbla begäranden, pågående rum och kvarvarande delade verk. Kontrollera återställning från backup och att raderade uppgifter inte återinförs av ett återställningsjobb.

En beständig spärr behöver gälla vid autentisering, läsning och skrivning i alla serverprocesser. Spärren måste även hindra gamla gästtoken från att återaktiveras när kontolänkar tas bort. Bevara minsta nödvändiga återkallelsedata tills token har löpt ut. Raderingsjournalen måste tåla avbrott mellan Auth och speldata.

## Beslut som återstår

* Tillfälliga gästrum kan få en inaktivitetstid, exempelvis 24 timmar. Alternativet är manuell städning under lokal utveckling. Automatisk städning kräver vald tid, kostnadsbedömning och prov av referenser.
* Delade stafettbilder kan behållas med anonymiserad attribution eller tas bort tillsammans med beroende presentationer. Alternativen påverkar övriga deltagares historik på olika sätt.
* Bestäm lagringstid för exportfiler, raderingsjournal och säkerhetskopior innan drift. Dokumentera hur återställning och slutlig städning ska fungera.

Ingen raderingsfunktion eller automatisk gallring aktiveras av detta förslag. Extern drift och granskning av integritet för barn återstår.

## Underlag

* [Supabase om användardata och radering](https://supabase.com/docs/guides/auth/managing-user-data)
* [Supabase om administrativ kontoradering](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser)
* [Databasplan](../DATABASE.md)
