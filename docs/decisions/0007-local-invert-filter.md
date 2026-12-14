# ADR 0007 · Första lokala filterprovet

**Status: FÖRSLAG för en avgränsad motorprototyp, inte ett produktbeslut.**

## Kontext

Fas 2 kräver förutbestämda filter med förhandsvisning, commit och ångra/gör om. Ritkontraktet innehåller redan `filterApply` med mål, preset och intensitet. Motorn behöver ett reproducerbart första filterprov utan externa renderingtjänster eller webbläsarspecifika färgfilter.

## Val för prototypen

* Börja med endast `invert` på ett enskilt olåst rasterlager. Intensiteten är 0–1. För varje RGB-kanal beräknas `round(c + intensity * (255 - 2c))`; alfakanalen bevaras. En kanal med alpha 0 lämnas oförändrad.
* Förhandsvisningen är tillfälligt tillstånd knutet till mål och aktuell revision. Varje ny intensitet beräknas från oförändrade källpixlar; preview ackumuleras inte. Preview skapar ingen ritoperation. Commit skapar en `filterApply`-operation, och avbrytningen **Original** rensar preview utan att ändra historik.
* Direkt lokal `applyOperation` avvisar filterändring på ett dokumentlåst lager. Återspelning av en redan committad operation förblir betrodd och måste ha serverns behörighetskontroll före motorn. Stafettens skyddade bidrag styrs av serverregeln enligt ADR 0002.
* Måltypen `composite`, övriga presets, permanent filterpanel och filter på hela dokumentet lämnas till nästa steg. Om lagerborttagning läggs till ska filterreferenser hanteras i samma ångrasteg eller borttagningen avvisas; de får inte lämna ogiltiga dokumentmål.

## Alternativ och följder

* Webbläsarens Canvas-filter hade varit kortare att implementera, men exakt färgresultat kan skilja sig mellan miljöer och blir svårare att återspela. En heltalsformel för invertering ger enkla pixelreferenser.
* GPU/worker kan minska kostnaden vid stora dokument men ökar komplexiteten för återställning och pixelprov. Prototypen börjar synkront och ska mätas innan bredare filter eller större arbetsytor.
* Preview måste samlas till högst en renderingsuppdatering per bildruta och får inte skapa fullstora kopior för varje reglagehändelse. Mät p50/p95 för 1920×1080 med 1/5/20 lager och dokumentera om mål för respons överskrids.

## Omfattning

Detta val uppfyller inte D05. Gråskala, sepia, blur, intensitetsreglage i UI, kompositfilter, avbryt/commit i Edge, filter på sammansatt lager, mobilprestanda och spelbehörigheter behöver egna tester och senare granskning.
