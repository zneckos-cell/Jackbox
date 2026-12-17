# ADR 0041 · Blind ritstafett

**BESLUTAT**, 2026-12-16. Robert har beslutat om ett tredje läge under Ritstafetten.

## Beslut

Alla väljer ett hemligt motiv samtidigt och börjar på varsin teckning. Servern fryser bidragen och flyttar varje teckning ett steg i en stabil ring. N spelare ger N omgångar och N slutbilder. Efter första omgången fortsätter spelarna utan instruktioner eller skrivna gissningar. Värden styr slutpresentationen av varje kedjas historia. Frivilliga reaktioner, slutomröstning och galleri återanvänder stafettens regler. Ingen individuell poäng krävs.

## Teknik och konsekvenser

Återanvänd stafettens planering, serverauktoritativa faser, motivkatalog och ritjournaler. En separat lägesgren skyddar befintliga flöden. Varje omgång får en fryst referens och ett redigerbart bidrag. Tidigare lager skyddas som standard. Servern filtrerar individuella vyer och avgör deadlines och inlämning. Presentationen använder frysta referenser i ordning.

En gemensam beskrivningsfas skulle avslöja eller fördröja moment som saknar plats i konceptet. En platt slutbild skulle förlora redigerbar lagerhistorik. Motorns gräns på tio lager gäller även vid tolv spelare. Servern sammanfogar därför kompatibla lager när gränsen nås. För övriga fall kan motorn i version 0.15 baka den synliga kompositen till ett lager genom en betrodd serveroperation. Klienter får inte skicka operationen. Ursprungliga frysta versioner och deras lager finns kvar i historiken.

Servern jämför pixlar före och efter sammanfogning. I en fortsättning som kräver sammanbakning redigeras den tidigare synliga kompositen som en grupp när värden tillåter ändringar. De individuella lagren finns i respektive fryst version. Dolda lager ingår i originalversionen och följer inte med i den sammanbakade gruppen.

Lokala flödesprov och webbläsarprov används före leverans. Extern publicering och ändringar av driftmiljö ingår inte.
