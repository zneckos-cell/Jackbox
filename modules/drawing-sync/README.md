# Ritningssynk

Den lokala mottagaren använder gemensamma DrawingSnapshot och CommittedOperation. Värden tillhandahåller aktuell läsbehörighet och en fabrik som skapar en isolerad DrawingViewer. Behörighet kontrolleras även efter asynkron laddning. Ingen åtkomst ges innan en giltig snapshot laddats.

Mottagaren verifierar längd, SHA-256, ritnings-ID och revision. Ordnade operationer spelas upp, identiska nyligen mottagna operationer ignoreras och luckor eller motstridiga revisioner kräver en ny snapshot. En snapshot måste täcka högsta observerade revision. Äldre operationer utanför det begränsade minnet rapporteras som inaktuella.

Anropa reset när behörighetskontexten ändras. Värden måste också stänga visningen när behörigheten återkallas och begränsa transportens meddelandestorlek före avkodning. Mottagaren ger ingen skrivbehörighet.

Modulproven använder en uttrycklig testdubbel för DrawingViewer. Ett integrationsprov använder även motorns journalviewer och jämför pixlar och metadata efter återspelning och luckåterhämtning. Serverbehörighet, transport, outbox och livepreview återstår. Inga nätverksanrop ingår.

Transportprovet simulerar 1, 3 och 5 procents förlust, omordning och korta avbrott. Mottagaren kräver en tillräckligt ny snapshot och återställer slutrevision och pixlar. Provet simulerar leveransordning i minnet och mäter ingen verklig nätverkslatens.

Kör `pnpm --filter @jackbox/drawing-sync run check:module`.
