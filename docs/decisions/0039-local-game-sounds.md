# ADR 0039 · Lokala spelljud

**FÖRSLAG**, 2026-12-15. Använd Web Audio för korta syntetiserade signaler vid spelfasernas start, de sista tio sekunderna, tidsslut, bildavslöjande och priser.

## Alternativ och konsekvenser

Ljudfiler kan ge rikare klang men kräver tillgångar och laddning. Web Audio ger små lokala signaler utan externa anrop. Ljudet är frivilligt. Gäster aktiverar det lokalt och konton använder profilens ljudval. Volymen sparas i webbläsaren.

Webbläsaren kan blockera ljud tills användaren har interagerat med sidan. Om ljud saknas eller blockeras fortsätter spelet med sina visuella signaler. Fasbundna markörer i fliken minskar upprepningar vid omladdning.

## Underlag

* [MDN:s rekommendationer för Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)
* [MDN:s vägledning om automatisk uppspelning](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)
