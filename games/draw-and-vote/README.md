# draw-and-vote

Rita & rösta använder `startLocalDrawingRound` för en lokal editorsession. Värden ger en ritmotor och sessionens UI-alternativ. `finish()` stänger den lokala editorn före PNG-export. Upprepade anrop delar på exporten och får egna bytekopior. Vid exportfel förblir editorn stängd och exporten kan provas igen. `destroy()` stänger editorn och förhindrar att en pågående export lämnar resultat.

Detta är lokal klientlogik. Servern måste själv kontrollera behörighet, deadline, revision och slutlig inlämning. PNG-data här är inte ett auktoritativt spelresultat. Fullständig spelintegration återstår.

Importera `@jackbox/draw-and-vote/prompts` för lokal, deterministisk motivselektion. Ge en injicerad slumpfunktion som returnerar värden i intervallet 0 till 1, där 1 är uteslutet. Frys väljarordningen vid start och använd samma ordning för följande rundor. Endast valda motiv-ID ska registreras som använda. Tre unika alternativ krävs, annars returneras tillgängligt antal så värden kan hantera bristen. Vuxenmotiv kräver uttryckligen kategorin adult och avstängt barnläge. Servern måste lagra val och slumpresultat för återförsök.

Bekräftelse kontrollerar serverns aktör, fasrevision, paus, deadline och erbjudna alternativ. Egen text valideras genom kommandokontraktet och kräver aktiverad inställning. Vid deadline kan ett tidsjobb välja ett av de giltiga alternativen. Anroparen ansvarar för sessionslås, idempotens och atomär lagring.

Kör `pnpm --filter @jackbox/draw-and-vote run check:module` för lint, typkontroll, bygge och lokala prov.

Ägare: draw-and-vote. Läs AGENTS.md och dokumentationen i projektroten.

## Lokala spelregler

`@jackbox/draw-and-vote/prompts` väljer tre unika katalogmotiv och en fryst väljarordning. Bekräftelse och reservval kontrollerar fas, revision, behörighet och servertid. Katalog och slumpkälla tillhandahålls av anroparen.

`@jackbox/draw-and-vote/ballots` validerar bekräftade röster och växlar reaktioner mot betrodd kontext. Anroparen måste låsa och spara tillstånd och kvitto atomärt. Komplett spelplugin och serverlagring återstår.

Sessionen fryser endast bekräftade inlämningar. Vid deadline hoppas uteblivna bilder över och en helt tom omgång går direkt till resultattavlan. Inga röster skapas för uteblivna röster. I öppet läge kan värden avsluta från resultattavlan med `finishSession`. Servervärden ansvarar för att den bekräftade bildreferensen är oföränderlig.
