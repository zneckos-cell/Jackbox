# ADR 0031 · Lokal API-server och PostgreSQL

## Status

BESLUTAT av Robert 2026-12-15. Godkännandet gäller lokal utveckling utan publicering eller köp.

## Beslut

Använd en beständig Node.js-process i `apps/server` med PostgreSQL. Servern äger medlemskap, kommandokvitton, ritningar och fasövergångar. Förfallojobb lagras i databasen och återtas vid omstart. Databasens klocka avgör om ett kommando är i tid efter låsning. Processen lyssnar på loopback.

## Alternativ och konsekvenser

En hanterad schemaläggare kan utvärderas senare mot samma återstarts- och behörighetsprov. Lokal drift kräver en separat PostgreSQL-instans och hantering av en privat gästhemlighet. Ingen extern drift, prenumeration eller publicering ingår.

För transaktioner används samma klient från anslutningspoolen. Se [node-postgres transaktioner](https://node-postgres.com/features/transactions) och [parametriserade frågor](https://node-postgres.com/features/queries).
