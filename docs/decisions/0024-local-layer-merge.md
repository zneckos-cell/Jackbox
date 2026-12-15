# ADR 0024 · Lokal lagersammanfogning

**FÖRSLAG** · 2026-12-15

Engine 0.12 sammanfogar ett synligt olåst normallager med det direkt underliggande lagret. Båda måste ha full lageropacitet och sakna riktade filter. Råa pixlar kombineras med source-over och källagret tas bort. Målflagga och namn bevaras. Handlingen kan ångras och återspelas.

Begränsningen undviker att ändra utseendet hos lagerfilter och blandningslägen mot andra lager. Byteavrundning vid halvtransparenta pixlar kan ge en skillnad på en kanalnivå. Stöd för andra fall och serversynk kräver separat verifiering.
