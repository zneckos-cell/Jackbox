# draw-and-vote

Rita & rösta använder `startLocalDrawingRound` för en lokal editorsession. Värden ger en ritmotor och sessionens UI-alternativ. `finish()` stänger den lokala editorn före PNG-export. Upprepade anrop delar på exporten och får egna bytekopior. Vid exportfel förblir editorn stängd och exporten kan provas igen. `destroy()` stänger editorn och förhindrar att en pågående export lämnar resultat.

Detta är lokal klientlogik. Servern måste själv kontrollera behörighet, deadline, revision och slutlig inlämning. PNG-data här är inte ett auktoritativt spelresultat. Motivval, röstning och övriga spelfaser återstår.

Kör `pnpm --filter @jackbox/draw-and-vote run check:module` för lint, typkontroll, bygge och lokala prov.

Ägare: draw-and-vote. Läs AGENTS.md och dokumentationen i projektroten.