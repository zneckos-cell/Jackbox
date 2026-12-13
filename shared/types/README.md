# types

Samordnaren äger `@jackbox/types` 0.1.0. Detta är ett privat kontrakt godkänt för fas 0. Läs [CONTRACTS](../../docs/CONTRACTS.md) och [AGENTS](AGENTS.md). Kör `pnpm check` i roten före användning. Andra paket behöver ett samordnat `workspace:*`-beroende.

```ts
import { RoomSnapshot } from "@jackbox/types";
import { FakeClock, roomFixture } from "@jackbox/types/testing";

const room = RoomSnapshot.parse(roomFixture());
const clock = new FakeClock(room.serverTimeMs);
clock.advance(1000);
```

`@jackbox/types/drawing` är ritmotorns enda ingång. Där finns även `parseOperation`. Paketets huvudingång ger bl.a. `parseCommand`, `GamePlugin`, `RoomGateway` och `DrawingTransport`. `mockDrawingServer` under `/testing` visar en lokal journal med återspelning och återkallelse. Se [ritprovet](tests/drawing.test.ts) för exempel. Testdubblarna får inte användas som server eller behörighetskälla i drift.
