# Instruktioner till Codex (alla moduler)

## Mål
Bygg en original spelplattform enligt README och docs. Ritmotorn är viktigast. Prioritera kvalitet, stabilitet, enkelhet för barn och ovana spelare samt att alla kan spela tillsammans. Inga kopior av befintliga proprietära UI eller spelassets.

## Arbetsregler
1. Läs README, docs/REQUIREMENTS.md, ROADMAP, CONTRACTS, TESTING och närmaste AGENTS.md före ändring.
2. Dokumentens beslutade krav får inte tas bort eller förenklas utan Roberts godkännande. Föreslagna standardvärden och teknikval kan utvärderas. Skriv beslut/alternativ och konsekvenser i docs/decisions/ som ADR.
3. Arbeta i din tilldelade branch/worktree. Håll dig till ägda sökvägar; begär samordning före ändring av delade kontrakt, låsfil, databasstruktur eller annan moduls interna filer. Enbart samordningsagenten integrerar och ändrar gemensam konfiguration, med tydligt beslut. Ändra aldrig AGENTS.md för att kringgå regler.
4. Använd TypeScript med strikt typning som föreslagen grund. Engelska i kod, mappar och filnamn; svensk projektdokumentation. Använd språknycklar för UI; håll sv/en kompletta. Ingen hårdkodad användartext i spelkomponenter.
5. Bygg modulärt, använd publika exporter och kontrakt. Ingen kopierad ritmotor i ett spel. Ritmotorn får inte importera nätverk, spel, React, Supabase eller autentisering. Ingen direktskrivning av klienter till auktoritativ spelstatus.
6. Ingen nyckel i kod eller loggar, inga produktionsskrivningar/utbetalningar/publiceringar utan godkännande. Använd lokala/mocked testmiljöer. Säkerhetsbeslut, beroenden och faktisk aktuell SDK-dokumentation verifieras innan implementering.
7. Leverera vertikala små steg med motsvarande tester. Anropa inte externa tjänster för rendering i spelet. Inga bildimporter i tävlingslägen. Inga osäkra genvägar (t.ex. att lita på klientens poäng eller klocka).
8. Före avslut: kör relevanta tester, lint, typkontroll, bygg och granska diff. Rapportera faktiska kommandon, resultat, breaker, kvarvarande begränsningar samt filer ändrade. Uppdatera modulens dokumentation och föreslå ändringar till centrala dokument. Markera aldrig funktion klar utan verifiering.
9. Om kontraktet saknas: skapa inte ett konkurrerande kontrakt. Begär beslut från arkitekturagenten, använd en mock som tydligt märks under väntetiden.
10. Ingen massiv omskrivning eller blind merge. Håll commits fokuserade; samordnaren söker regressionsfel efter varje merge. Ändra inte andras orörda arbete. Vid konflikt, stanna och samordna.

## Kravmarkering i dokument
**BESLUTAT** = uttryckligen överenskommet koncept/krav. **FÖRSLAG** = tidigare rekommendation, utgångspunkt för implementation efter granskning. **ÖPPET** = beslut behöver fattas. Arkitekturagenten konkretiserar, men ändrar inte beslutad spelupplevelse.
