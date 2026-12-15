# ADR 0027 · Lokala streckutkast

**FÖRSLAG** · 2026-12-15

Det lokala ritprovet sparar ett pågående frihandsstreck högst var femte sekund och vid dold sida. Utkastet innehåller en validerad journal med ett avslutat streck och lagras separat från den ordinarie journalens kanoniska prefix. Vid återställning kontrolleras hash och prefix. Ett återställt streck kan ångras. Slutförande och avbrott rensar ägarens utkast genom en atomisk skrivning.

Ett exklusivt Web Lock per lokal ritning låter en flik återta ett övergivet utkast. Andra flikar läser den ordinarie journalen och får konflikt om de försöker skriva över ett aktivt utkast. Om Web Locks saknas fortsätter vanlig journalsparning utan streckutkast. Lagringskvot och journalens befintliga storleksgränser gäller fortsatt.

Låsets livslängd följer [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API).

Stödet omfattar lokala frihandsstreck samt linjer, rektanglar och ellipser. Fysisk mobil och serversynk är fortsatt öppna. Webbläsaren kan avbryta sista skrivningen vid stängning, så senaste färdiga checkpoint är återställningspunkten.
