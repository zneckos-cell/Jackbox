# Ritstafetten

`planRelay` beräknar en lokal, fryst plan från en ordnad deltagarlista och stabila kedje-ID:n. Gemensamt läge använder ett kedje-ID och parallellt läge ett per deltagare. För varje steg beskriver plats `(kedjeindex + steg) mod N` och nästa plats ritar. Varje person beskriver och ritar en gång per kedja.

Planen innehåller valet för låsta tidigare lager. Den verkställer inga lås eller behörigheter. Deltagarlistan ändras inte under en session. Serverfaser, skip, återanslutning, bildöverlämning och presentation återstår.

Den lokala hjälparen `@jackbox/drawing-relay/handoff` validerar beskrivning och inlämning mot värdens aktuella aktör, fas, klocka, tilldelning och tidigare inlämningar. Bildinlämning kräver en matchande fryst referens från en betrodd adapter. Värden måste lagra resultat och kommandokvitto atomärt och verkställa lagerlås separat.

`@jackbox/drawing-relay/plugin` använder gemensam faslogik för beskrivning, ritning och avslöjandemarkör. Vid utebliven beskrivning hoppas den aktuella ritningen över. Vid utebliven inlämning finns ingen ny fryst bild och tidigare giltig referens behålls. Tidsövergångar förankras i föregående deadline. Värden måste autentisera aktuell rumsmedlem även för åskådare, ge betrodda kedje-, ritnings- och presentationsadaptrar och skydda åtkomst till ritdata. Utan dessa kan bildöverlämning och presentation inte köras. GameView innehåller ännu inget presentationsinnehåll för relayReveal. Slutomröstning och bildspel återstår.

Kör `pnpm --filter @jackbox/drawing-relay run check:module` efter installation och kontraktsbygge.

Vid `relayReveal` innehåller vyn steg med beskrivare, ritare, instruktion och frysta bilder före och efter. Saknade bidrag visas som null. Tidigare giltig bild används som före-bild även när ett mellanliggande bidrag saknas. Under övriga faser lämnas endast behörig tilldelning ut. Värdens presentationsadapter måste ge skyddade referenser utan privata ritnings-ID:n.

Modulprovet kontrollerar att andra spelares instruktioner döljs före avslöjandet och att avslöjandet innehåller rätt steg och saknade bilder.

Värden går vidare från avslöjandet med `advance`. I parallellt läge kan en frivillig slutomröstning på 30 sekunder hållas om minst två kedjor har bilder. Varje behörig person får en röst på en kedja. Alla aktiva har bidragit till kedjorna, så en egen kedja behöver inte undantas. Värden kan gå vidare tidigare. Vid deadline går spelet vidare till utmärkelser och sedan galleri. Reaktioner på slutbilder under avslöjandet räknas separat. Delade vinster visas vid lika antal.

Vid uteblivna bilder används kedjans senaste giltiga frysta bild. Inga röster eller reaktioner fabriceras. Servern måste ge stabila presentationsreferenser och aktuella behörigheter.
