# ADR 0025 · Lokala helbildsfilter

**FÖRSLAG** · 2026-12-15

Engine 0.13 tillämpar filter med målet `composite` efter synliga lagers egna filter, opacitet och blandning. Helbildsfilter följer sin inbördes ordning. Förhandsvisning och PNG använder samma ordning. Pipettens aktiva lager förblir oberoende av helbildsfilter.

Minst ett lager måste vara synligt och synliga lager måste vara olåsta vid tillämpning och borttagning. Ett färdigt resultat kan återanvändas mellan bildrutor. Pågående drag räknas om utan att invänta en dokumentrevision. Fullbildsfilter kräver tillfälliga raster och målutrustningens prestanda återstår att mäta. Serversynk är öppen.
