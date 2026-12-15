# Poäng och bildpriser

`localScoring` implementerar kontraktets Scoring för frysta, redan behörighetskontrollerade röster och reaktioner. Poäng bevaras som summa och antal. Bildpriser jämför exakta kvoter och delar pris vid lika resultat. Aktiva reaktioner räknas en gång per person, bild och typ. Kategorier utan reaktioner hoppas över.

Dubbla röster eller reaktioner i underlaget avvisas. Anroparen ansvarar för medlemskap, egenröstning, fas, tillåtna reaktioner och fryst underlag. Personliga utmärkelser och sessionsrankning kräver ytterligare underlag och återstår.

`scoreRound` summerar deltagarnas frysta bildresultat. Utebliven bild eller bild utan giltiga röster ger noll poäng. Antalet röster bevaras så att gränssnittet kan visa när en bild saknar betyg.

Kör `pnpm --filter @jackbox/awards run check:module` efter rotbygget.
