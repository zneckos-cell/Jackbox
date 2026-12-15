# Lokal session för Rita & rösta

`@jackbox/draw-and-vote/session` exporterar `createDrawVotePlugin`. Motorn följer GamePlugin och hanterar motivval, ritning, röstning, avslöjande och roundResults. Fasta rundantal och rotation fortsätter till finalResults. Väljarordning och tidigare runddata bevaras. Slutrankning, priser, galleri och rematch återstår. Öppet rundantal kan fortsätta tills katalogen tar slut. Kontraktet saknar ett särskilt avslutningskommando för öppet läge.

Värden måste autentisera aktuell rumsmedlem före varje anrop och skapa ViewerContext på servern. Aktiva måste ingå i den frysta listan. Åskådare måste vara behöriga aktuella rumsmedlemmar. Ge endast behörigheter som gäller aktuell fas. Lagra tillstånd, kvitton och jobb atomärt under sessionslås. Hantera upprepade commandId innan validering. Läs servertid efter låsning.

Ritningsadaptern ska tillhandahålla en oföränderlig bild från rätt revision och tillämpa deadline även när ingen klient är ansluten. `readFinal` måste kunna ge en fryst senaste eller tom bild vid tidsgränsen. Om den saknas lämnas fasen oförändrad för serverns återförsök. Presentations-ID och bildreferenser ska vara ogenomskinliga och sakna upphovsinformation. Ingen lagring eller bildserver ingår i pluginen.
