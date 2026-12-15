# ADR 0017 · Lokala panelpreferenser

**Status: FÖRSLAG för lokal utveckling.**

## Val

Visa och dölj lager- och filterpanelerna i avancerat läge. Återställ återgår till synliga paneler. Webbvärden lagrar enbart dessa visningsval i webbläsarens localStorage. Ritdokument och historik påverkas inte.

## Alternativ och följder

Att spara valen i ritjournalen skulle knyta gränssnittet till bilden. Separat lagring låter samma val gälla när en annan ritning öppnas. Om lagring saknas gäller valen under besöket. Flytt och storleksändring av paneler återstår.
