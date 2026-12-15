# ADR 0026 · Lokal lagerförflyttning

**FÖRSLAG** · 2026-12-15

Engine 0.14 tillåter ett valfritt `translation` i befintlig lagertransform. X och Y anges som andelar av bildens bredd och höjd inom −1 till 1. Förflyttningen tillämpas efter rotation och skalning. Raster utanför bilden klipps och samplas med närmaste granne. Äldre dokument behåller tidigare transformsemantik och avvisar förflyttningsfältet.

Lagerpanelen erbjuder dragordning inom samma lista och över olåsta lager. Flyttknapparna finns kvar för tangentbord. Fysisk pekverifiering och serversynk återstår.
