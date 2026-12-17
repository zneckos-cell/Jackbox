# Samarbetskontrakt · lokal gästuppgradering

## Blind ritstafett

`relaySettings.mode` accepterar även `blind`. Faserna `promptSelect` och `draw` kan innehålla `blindRelay` med omgång, totalt antal, antal inlämnade, antal spelare och egen inlämningsstatus. Motivval och ritning använder befintliga kommandon. Servern skickar endast egna motiv och tilldelningar före avslöjandet. I `relayReveal` anger `describerId` motivets väljare, `drawerId` respektive bidragsgivare och första stegets `instruction` ursprungsmotivet. Värden styr gemensam `playback` med det revisionsbundna kommandot `setRelayPlayback`. Indexet avser presentationssteget och `playing` anger uppspelningsläget. Äldre lägen fortsätter använda sina befintliga vyer. Se [ADR 0041](decisions/0041-blind-relay.md).

Ritmotorversion 0.15 läser tidigare dokument och kan återspela `layerFlatten` i betrodda journaler. Servern avvisar operationen från klienter. Frysta tidigare versioner behåller ursprungliga lager. Formatversionen är fortsatt 1.

`POST /account/guest-link/preview` kräver aktiv kontosession, verifierad gästreferens och rätt ursprung. Svaret innehåller rum, avslutade sessioner, antal egna teckningar och ett manifest. `POST /account/guest-link` kräver uttrycklig bekräftelse och samma manifest. Webbproxyn binder bekräftelsen till förhandsvisningen. Ändrat underlag avvisas och gästreferensen spärras efter lyckad överföring.

`GET /account/history` listar överförda sessioner. `GET /account/history/:sessionId` ger en skrivskyddad vy och referenser till egna frysta teckningar. `GET /account/history/:sessionId/images/:drawingId` hämtar enbart kontots egna bilder. Alla tre kräver aktiv kontosession. Se [ADR 0038](decisions/0038-explicit-guest-upgrade.md).

## 0.19.0 kontosäkerhet

Den lokala HTTP-gränsen `POST /account/game-token` kräver verifierad kontosession och rätt ursprung. Den svarar med `token` och `accountId`. Spelreferensen verifieras av servern och binds till den lokala sessionen. Webbens `POST /account/game-session` förmedlar referensen i en krypterad HttpOnly-kaka. Ingen ändring av delade typer krävs. Se [ADR 0036](decisions/0036-local-account-game-identity.md).

`AccountSecurity` omfattar lösenordsbyte och begäran samt slutförande av adressbyte. Servern kräver återautentisering för ändringar och binder adressens kod till en väntande session. Se [ADR 0035](decisions/0035-local-account-security.md).

## 0.18.0 kontoflöden

`AuthGateway` har `completeVerification(code)` och `completePasswordReset(code, password)` för att slutföra e-postverifiering respektive återställning. Anroparen måste binda koden till ett privat, kortlivat engångsflöde med rätt syfte och PKCE-verifierare. Metoderna returnerar ingen session. Se [ADR 0034](decisions/0034-local-account-adapter.md). Äldre implementationer behöver uppdateras.

## 0.17.0 galleriurval

Version 0.17.0 lägger till `setGalleryQuery`, valfritt galleriurval och skaparförteckning samt reaktionsdata i avslöjanden. Äldre gallerivyer utan de valfria fälten förblir läsbara. Se [ADR 0033](decisions/0033-gallery-and-history.md).

## 0.16.0 lokala spelpresentationer

Version 0.16.0 lägger till `finishSession`, `setGalleryPage` och `relayVote` samt valfri presentationsdata för resultat, priser, galleri, stafettavslöjande och slutomröstning. Befintliga fasvyer utan presentation förblir läsbara. SchemaVersion är fortsatt 1. Äldre klienter behöver uppdateras innan de skickar de nya kommandona. Servern projicerar endast tillåtna referenser.

## Tidigare lokal lagerförflyttning

Kontrakt 0.15.0 läser engineVersion 0.1–0.14. Lagertransform i 0.14 kan ange valfri normaliserad förflyttning efter rotation och skalning. Se [ADR 0026](decisions/0026-local-layer-translation.md).

## Tidigare lokala helbildsfilter

Kontrakt 0.14.0 läser engineVersion 0.1–0.13. Helbildsfilter kräver 0.13 och använder befintligt filterApply med målet composite. Se [ADR 0025](decisions/0025-local-composite-filters.md).

Lokal sammanfogning kräver 0.12 och använder befintligt layerMerge. Se [ADR 0024](decisions/0024-local-layer-merge.md).

Lagertransform kräver 0.11 och använder befintligt layerTransform. Se [ADR 0023](decisions/0023-local-layer-transform.md).

Neon kräver 0.10 och använder befintligt filterApply. Se [ADR 0022](decisions/0022-local-neon-filter.md).

Kontrakt 0.10.0 läser engineVersion 0.1–0.9. Oskärpa kräver 0.9 och använder befintligt filterApply. Se [ADR 0021](decisions/0021-local-blur-filter.md).

## Tidigare lokala kontrakt

Kontrakt 0.9.0 läser engineVersion 0.1–0.8. Pixelkonst kräver 0.8 och använder befintligt filterApply. Se [ADR 0020](decisions/0020-local-pixelate-filter.md).

## Tidigare filterversioner

Kontrakt 0.8.0 läser engineVersion 0.1–0.7. Vivid kräver 0.7 och använder befintligt filterApply. Se [ADR 0019](decisions/0019-local-vivid-filter.md).

## Tidigare lokala versioner

Kontrakt 0.7.0 läser engineVersion 0.1–0.6. Blandningslägen utöver normal kräver 0.6. Befintligt layerBlend används. Se [ADR 0016](decisions/0016-local-layer-blending.md).

Kontrakt 0.6.0 läser engineVersion 0.1–0.5. Borttagning av enskilda filter kräver 0.5 och använder befintligt indexfält. Se [ADR 0015](decisions/0015-local-filter-removal.md). Serversynk kräver separat versionsförhandling.

Kontrakt 0.5.0 läser engineVersion 0.1–0.4. Kontrast kräver 0.4, sepia 0.3 och gråskala 0.2. Se [ADR 0014](decisions/0014-local-contrast-filter.md). Operationsfält och formatversion är oförändrade.

Kontrakt 0.4.0 läser dokument med engineVersion 0.1, 0.2 och 0.3. Sepia kräver 0.3, gråskala 0.2 eller senare. Operationsfält och formatversion är oförändrade. Se [ADR 0013](decisions/0013-local-sepia-filter.md). Serveraktivering kräver separat versionsförhandling.

`DrawingDocument` tillåter högst 10 lager och `layerReorder` index 0–9. Dokument med fler lager avvisas vid validering. Befintliga data skrivs inte om automatiskt. Se [ADR 0012](decisions/0012-ten-layer-limit.md).

Samordnaren äger [källan](../shared/types/src/index.ts). **Fas 0-kontraktet 0.1.0 godkändes av Robert 2026-12-13** med `schemaVersion = 1` och `formatVersion = 1`. Den lokala kompatibilitetsutökningen 0.2.0 lägger till `DrawingDocument.engineVersion = 0.2.0` och bevarar läsning av 0.1.0-dokument. Gråskala finns redan i operationens preset-enum, så payload och `formatVersion` ändras inte. Engine 0.2 skriver gråskala endast i dokument 0.2; engine 0.1 avvisar det nyare dokumentet. Ingen server-/nätverkskapacitet förhandlas ännu. Se [ADR 0011](decisions/0011-local-grayscale-filter.md). Paketet är privat. Inget har skickats till ett paketregister.

## Kodens omfattning i denna version

| Import | Gräns |
| --- | --- |
| `@jackbox/types/drawing` | ID, dokument, lager, preview, operationer, snapshot, fryst referens, läsare och skrivbar motor. Enda ingången för ritmotorn. |
| `@jackbox/types` | Även identitet, profiler, rum, inställningar, kommandon, kvitton, spelvyer, händelser, plugin, transport, poäng, språk och behörigheter. |
| `@jackbox/types/testing` | `roomFixture()`, `FakeClock` och `mockDrawingServer`. Endast lokala testdata. |

Använd `parseCommand` och `parseOperation` för UTF-8-bytes. Sätt även gränser i transporten innan hela kroppen tas emot. Övriga schemas har `parse` och `safeParse`. Testgränserna är 16 KiB per kommando, 64 KiB per operation, 16 operationer per testbatch, 64 punkter per preview, 512 per beständig del och 64 MiB per snapshot. Verifiera längd, hash och avkodad resursåtgång separat. Antal och storlekar är förslag.

* `createRoom` och `join` har ännu inget internt roomId. Servern skapar eller slår upp rummet. Övriga kommandon anger roomId. Lobbyadministration använder `expectedLobbyRevision` och spelfaser `sessionId` samt `expectedPhaseRevision`. Rollbyte mitt i spel kräver dessutom kontroll av aktuell fas och låst uppställning på servern. `ViewerContext` är internt. Ge aldrig klienten hela detta objekt.
* `GameView.phase.phaseKey` styr vilka data som får finnas. `clock` skiljer aktiv deadline från paus, null betyder ingen tidsgräns. `GameEvent` förmedlar enbart mottagarens aktuella vy eller sanerade rumsvy. Nytt visnings-ID vid anonym röstning enligt [ADR 0003](decisions/0003-server.md). `Score` bevarar summa och antal. Noll röster är obedömt.
* `orderedLayers` anger ordningen utan ett extra index. `PreviewSegment` är tillfälligt. `stroke` omfattar penna, pensel och sudd. `CommittedOperation` tillför resultatets revision. Kontroll av existerande lager, lås, uppdragsägare och återspelning hör till motorn och servern. Se [ADR 0002](decisions/0002-drawing.md).
* Testtransporten har en enda fas och ett dokument i minnet. Den återger en given snapshot och efterföljande journal. Varken databas, nätverk, riktig autentisering, fristående tidsjobb, rasterkodning eller pixelvalidering ingår. Slutresultat, prisutdelning, galleri och stafettpresentation har fasnamn men behöver egna datavyer och kommandon före respektive integration. Använd inga konkurrerande lokala protokoll.

Följande avsnitt beskriver målbilden. Vid skillnader i namn anger tabellen och kodens exporter ovan vad som faktiskt kan användas i provet.

## Identiteter och förtroende
opaque RoomId, SessionId, PlayerId, AccountId, DrawingId, RoundId, ChainId, LayerId, OperationId, CommandId. Skilj publik rumskod från RoomId och spelarmedlemskapstoken. Guest vs account session binds av server till stabilt PlayerId per rum. Ogenomskinliga ID:n skapar inte behörighet av sig själva.
* PlayerSummary { playerId, nickname, role: active|spectator, isHost, connected, ready, startConfirmed }
* ViewerContext på server: subject identity, room membership, role, assignedDrawingIds, permissions. Klientens playerId/hostflagga är inte bevis.
* Settings: gameKey, locale, promptLocale, durationMs, roundsPolicy, categories, childFriendly, customPromptEnabled, earlyFinish, spectatorsEnabled, spectatorsCanVote, spectatorLiveEnabled, allowRoleChange, anonymous, reactionTypes, relaySettings. Validera och frys per session.
* ServerTimestamp: UTC milliseconds; PhaseKey och monotont phaseRevision. Kontraktet för serverTime och deadline ska användas av alla timer-renderers.

## Gemensamma spelkommandon
CommandEnvelope { commandId, schemaVersion, roomId, sessionId?, expectedPhaseRevision?, kind, payload }; server hämtar identitet från session. Små typade payloads, inte "ändra godtyckligt state". Exempel command kinds: join/leave, setReady, confirmStart, setSettings, selectPrompt, submitDrawing, vote, toggleReaction, advance, pause, resume, kick, setRole, transferHost, rematch, changeGame. Återanslutning autentiserar existerande medlemskap.
CommandResult { commandId, ok, latestRevision, errorCode? } med lokaliserbara felkoder. Idempotens per autentiserad aktör och kommandonyckel; upprepade nätverksförsök förändrar inte state två gånger. Event { eventId, schemaVersion, roomId, sessionId?, revision, kind, serverTimeMs, payload } till tillåten vy, och hämta snapshot för recovery.

## RoomSnapshot och GameView
RoomSnapshot: roomId, code, hostPlayerId, players, lobbyRevision, settings, activeSessionSummary, serverTime. GameView: sessionId, gameKey, phaseKey, phaseRevision, serverTimeMs, deadlineMs?, pausedRemainingMs?, ownPermissions, per-view data.
Föreslagna faser:
* Rita & rösta: lobby → promptSelect → draw → voting → reveal → (nästa voting eller roundResults) → nästa promptSelect eller finalResults → awards → gallery → lobby.
* Ritstafett: lobby → describe → draw → (nästa describe eller relayReveal) → valfri finalVote → awards/gallery → lobby.
* Paus är overlay state som stoppar deadline och blockerar berörda kommandon, inte omskrivning av alla faser.
* Snapshot för valperson får tre motiv; andra endast vem väljer och deadline. Under voting anonym klientvy innehåller endast tillåten finalbild, prompt och information om att egen röst inte tillåts. När avslöjande, visa author och sammanställning. Åskådare får tillåten livekanal separat.
GamePlugin interface, konkretisera i kod: initialState(config, participants, seed), validateCommand(state, actor, command, clock), reduce(authorized command, state), handleDeadline(state, expectedPhaseRevision, clock), projectView(state, viewer). Rena övergångar där möjligt; IO via repositories/adapters och atomära transaktioner. Engine äger generiska transitions, plugin äger spelregler. Definiera testbar FakeClock.

## Ritdokument
DrawingDocument { drawingId, formatVersion, engineVersion, width, height, background, revision, orderedLayers, committedFilters, ... }
LayerMeta { id, name, order, visible, opacity, locked, blendMode, ownerContributionId? }; pixel content separat från metadata. JSON + binärt format beslutas efter benchmark, med storleksgräns och validering.
DrawingOperation { opId, drawingId, formatVersion, baseRevision, resultingRevision? (server/author), kind, payload }; typer som strokeBegin/strokeSegments/strokeEnd, erase, fill, shape, text, layerCreate/remove/duplicate/reorder/rename/visibility/lock/opacity/merge/blend/transform, filterApply/remove, undo/redo, clear, pasteInternalPatch. Särskilj tillfällig streamingstroke och committad undo-enhet. Revision är ordnad per dokument; identitet/ägare hämtas server-side. Alla payloads måste ha bounded dimension/koordinater, antal punkter, färg, opacitet och bytes. Reject okänd version, inga råa HTML-kommandon.
DrawingSnapshot { drawingId, documentVersion, revision, contentHash, bytesRef, createdAt }; final FrozenDrawingRef { drawingId, revision, finalImageRef, documentRef?, status }. Snapshot bytes kan vara komprimerad raster/lagerbundle. Ordning och hashsemantik ska definieras (t.ex. kontrollsumma för serialiserad snapshot, ej cross-browser pixelhash utan test).
DrawingEngine API (utkast):
* createDocument(options), loadDocument(snapshot), getDocumentMeta()
* setTool(options), input(pointer event), applyOperation(op)
* undo/redo, exportPNG(), exportProject(), createSnapshot(), onCommittedOperation(listener), onPreviewSegment(listener)
* setViewport, resizeViewport, render(target); lokal viewport är inte ritoperation.
Engine returnerar felkoder samt publika event; ingen IO till multiplayer, ingen direkt publik DOM-komponent. Testa rendering genom Canvas-adapter eller realistisk browser. Tillgång till write/read-only separeras.

## DrawingSync
DrawingTransport: appendAuthenticatedOps(batch), subscribeAuthorizedDrawing(drawingId, afterRevision), fetchSnapshotAndCursor(drawingId), submitFinal(expectedRevision). Klient upprätthåller outbox lokalt, retry med dedupe, server tilldelar verifierad ordning/validerar deadline, upptäcker gaps; hämtar snapshot och replay från cursor. Varken andra aktiva eller åskådare kan modifiera ritningen. Authoritative final snapshot fryst vid handoff/deadline; snapshots från framtida revision nekas. Åskådare får aldrig sändningsrätt; kunskap om drawingId räcker ej. Renderer i readonly behöver kunna visa rasterpatchar och händelser. API för att byta åskådad ritare avregistrerar tidigare prenumeration och hanterar race med gammal response.

## Votes / reactions / awards
Vote { drawingId, voterPlayerId, rating (int 1..10), confirmedAt }; unik drawing+person. Reaction { drawingId, voterPlayerId, type, active }; unik drawing+person+type. Server räknar/fryser endast enligt behörighet och aktuell fas. Award metadata: awardType, scope=image|player|session, subjectIds[], value, voteCount?; flera subjectIds vid delad utmärkelse. Definiera lexikografiskt stabil presentationsordning, aldrig avrunda som tie-break. Spelspecifika scoringstrategier publiceras via game engine/awards gränssnitt.
## Localization, auth och profiler
locale sv|en, stabil key, interpolering med säkert escapad text; promptId + två språkfält. AuthGateway har signIn, signUp, signOut, resetPassword, resumeSession, upgradeGuest, profiles adapter. GuestCredential/token skyddas och roteras där möjligt, aldrig lägg i URL. Profiles har offentligt tillåten nickname/avatar (rumsvy) och privat kontodata, separata views. Config får endast exponerade variabler med explicit allowlist.
## Leveransfas 0
Samordnare förankrar namn/schema, events/payloads, state machine, deadline-policy, schemaVersion och databasgräns. Skapa schemas, fixtures och mockad transport så UI/motor/engine kan utvecklas utan riktiga endpoints. Publicera vilka exporter agenter får importera. Bump kontrakt + migreringsanteckning vid varje ändring, meddela alla beroenden före merge.
