# Ändringshistorik

## 2026-12-13 | Start av fas 1
* Samordnaren har förberett gemensam körning av modulernas lokala kontroller efter kontraktsbygget. Grupp 1 arbetar i separata grenar från `fc841b4`.
* Integrerat i ordning efter granskning och med `pnpm check` efter varje gren.
  1. Ritmotor `f3d7dd3` med penna på ett lager, ångra/gör om och återspelning i minnet. Vid separat prov på 1920×1080 gav 100 drag följt av ångra och gör om 102 operationer och identiska pixelbuffertar efter återspelning i ett nytt dokument. Canvas-målet var simulerat.
  2. Multiplayer `e8852a0` med lokala regler för Ready, Start, rollbyten och ändrade inställningar.
  3. Webb `b532fd2` med svensk och engelsk gästingång till ett lokalt provrum.
  4. Autentisering `538cf13` med testdubbel för gäster, sessionstid, ihågkomst och utloggning.
* 39 tester i `pnpm check` och ett separat webbläsarprov i Edge passerade. Delarna är fortfarande fristående. Nästa prioritet är att prova pennan med riktig Canvas och pekhändelser, mäta respons och säkra journalen vid avbrott. Övriga verktyg, sammankopplad lobby, riktig autentisering och testdatabas återstår.

## 2026-12-13 | Godkänd fas 0
* Lagt till lokal verktygskedja, låsfil, CI-konfiguration, `@jackbox/types` 0.1.0 med scheman, testdubblar och tester samt Canvas-prov.
* Dokumenterat fem ADR, mätvärden, kostnadsantaganden, ansvar och öppna frågor i [granskningsunderlaget](PHASE_0.md). Robert godkände grunden och förberedelse av grupp 1 med ritmotorn först.

## 0.0.1 | 2026-12-13
* Skapat scaffold, svenska projektdokument, modulinstruktioner, agentprompter och worktreeverktyg.
* Inga färdiga körbara spel, tjänster eller beroenden inkluderade.
* Implementering, backend och ramverk inväntar fas 0.
