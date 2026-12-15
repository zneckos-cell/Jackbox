# Privata profiler

`createPrivateProfiles(identity, store)` implementerar befintligt `Profiles`-kontrakt. `identity` ska komma från en betrodd serveradapter som verifierar aktuell identitet. Gäster och saknade identiteter nekas. Konto-ID hämtas aldrig från ändringarna. Läs- och skrivsvar valideras och måste tillhöra kontot.

`ProfileStore` är en injicerad lagringsport. En riktig implementation måste kontrollera ägarskap atomärt vid skrivning och skydda privata data. Denna modul ansluter inte till en databas eller autentiseringstjänst. Avatarstöd kräver en kompatibel lagringsadapter. E-post ingår aldrig i profilkontraktet.

Kör `pnpm --filter @jackbox/profiles run check:module` från roten. Proven använder fiktiva konton och en minneslagring för att kontrollera isolering, validering och nekade svar.
