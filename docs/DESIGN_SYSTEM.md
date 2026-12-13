# Designsystem

Original design: mörk bas, lekfull men inte plottrig, tydliga färgaccenter och läsbar typografi. Inspireras av sociala partyspelens tydlighet och ritverktygens bekanta funktioner, inte deras exakta proprietära design, logotyp, ikoner eller grafik.
* Föreslagen palett: bakgrund #121722, panel #212838, neutral #9AA7BD, text #F5F7FC, primär #9D8CFF, success #36C98A, warning #F1C66D, error #F07878. Använd tillgängliga kontraster och verifiera; färg aldrig enda statusindikator.
* Sans-serif systemfont, responsiv layout, goda touchytor (mål 44×44 CSS px), fokusmarkering, keyboard navigation, screen-reader labels, reduced-motion, färger med namn, högkontrast i canvas controls.
* Timer stor och tydlig, både siffror och visuell signal, ingen snabbt blinkande grafik. Individuellt ljud av/på/volym. Korta diskreta ljud vid start, sista 10 s, slut, bildavslöjande och prisutdelning. Ingen röstchatt. Autoplay-regler hanteras efter användarinteraktion. Ljud får inte vara nödvändigt för förståelse.
* Startsida: tydliga kort för Rita & rösta, Ritstafetten, Ritstudio och framtida Quiz/Tankeövningar (kan markeras ej tillgängligt). Gäst/login/registrering, språkval, skapa/anslut. Inget konto tvång. Enkla nickfält. Room code copy/share tydligt.
* Lobby: deltagarlista med namn, host-krona plus text, separat Ready/Start; åskådare i egen sektion, synliga status/anslutning. Hostinställningar i egen panel/drawer, inte dubbel layout. Serverfel i aktuell kontext.
* Motivval: 3 kort + fjärde eget. Visad tid, bekräftelse, textfält, teckenräknare. Väntande spelare ser vem väljer utan att se privata val.
* Ritläge: prompt och timer ovanför, största möjliga canvas; gemensamma verktyg nära canvas; färgpalett och storlek, undo/redo, Klar med bilden. Advanced via toggle; paneler för lager/filter/historik, dolda/flyttbara/resizable på desktop när möjligt. Mobil drawer/bottom sheet, undvik oavsiktliga drag och zoom, stöd porträtt/landskap. Helskärm och normal vy. Bibehåll dokumentet genom växling.
* Åskådare: stor readonly canvas, namnlista, motiv, timer, status, byt konstnär direkt; offline/gapindikator. Ingen förmåga att rita. Spelare i stafett har bara tillåtet dokument.
* Röstning: stor helskärmsbild och 1–10 i tydlig ordning, bekräftelse, visat vänteläge. Avslöjande: konstnär, betyg och reaktionsikoner med text/antal; host Nästa. Även barnvänlig uppsättning reaktioner.
* Prisutdelning: totalvinnaren först, varje kategori i eget stort bildsteg, delade vinster synliga och konfetti med reduced-motion. Gallery: sortera/filter på motiv, artist, score, reaktioner; PNG/ZIP.
* Stafett: visa vems tur, instruktion, canvas och stegräknare. Efteråt tydlig före/efter-tidslinje och instruktion med namn, GIF som förslag.
* Profil: privat default, språk/sound/mode, ändra säkerhet, glömt lösenord och kom ihåg mig; även guest sparade lokala inställningar. Fel/timeout/session expired begripliga.
* i18n: sv/en nycklar med format, inga långa texter inbakade i bilder. Säkert interpolerade nicknames och prompts. Testa både språk och långa strängar.
