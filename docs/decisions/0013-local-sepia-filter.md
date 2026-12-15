# ADR 0013 · Lokal sepiafilterprototyp

**Status: FÖRSLAG för lokal utveckling. Serversynk och produktionsaktivering är öppna.**

## Val

Lägg till sepia på ett synligt och olåst rasterlager. För varje RGB-byte beräknas målkanalerna med raderna `0.393 0.769 0.189`, `0.349 0.686 0.168` och `0.272 0.534 0.131`. Avrunda och begränsa varje målkanal till 255 före interpolation med intensitet 0–1. Avrunda sedan resultatet. Alfa bevaras. Filterkedjor följer journalordningen.

Förhandsvisning är tillfällig. Tillämpning skapar en ångringsbar operation. Nya dokument märks `engineVersion=0.3.0`. Version 0.1 och 0.2 kan läsas och får inte skapa sepia. Gråskala stöds fortsatt i 0.2 och 0.3. Formatversion och operationsfält är oförändrade.

## Alternativ och följder

En separat kanal-LUT kan inte beräkna sepia eftersom varje målkanal beror på alla tre källkanaler. Den befintliga RGB-pipelinen används därför. Canvas inbyggda filter undviks för att hålla pixelavrundningen definierad. Inverterns befintliga LUT-väg behålls. Prestanda på målutrustning återstår att mäta. Synk kräver separat versionsförhandling.

## Verifiering

Kontrollera exakta färgbyte, alfa, intensitet, filterordning, preview, avbryt, commit, undo/redo och återspelning. Kontrollera avvisning för äldre dokument och lokaliserad editor i Edge.
