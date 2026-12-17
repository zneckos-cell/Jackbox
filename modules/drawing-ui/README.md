# drawing-ui

`@jackbox/drawing-ui/filter-session` samlar förhandsvisning, avbrott och tillämpning. Värden ger mål, revision och tillgänglighet samt motorfunktioner. `sync()` avbryter en förhandsvisning när sammanhanget ändras.

`@jackbox/drawing-ui/session` samlar dokumenthändelser och ritytans livscykel i `bindEditorSession`. Värden ger en dokumentport, journal och canvasfabrik samt vid behov verktygsreglage och pekarhandlingar. Sessionen återställer historikknapparna, uppdaterar dem vid ändringar och avregistrerar vid `destroy()`. Lagring och behörigheter ligger hos värden.

`@jackbox/drawing-ui/document` binder dokumenthändelser till historikstatus. `bindEditorDocument` tar en händelseport och valfri journal, vidarebefordrar även delstreck och räknar färdiga ångringsenheter. `destroy()` avregistrerar lyssnaren. Värden ansvarar för lagring och motorn.

`@jackbox/drawing-ui/surface` samlar canvasadapterns livscykel med historikknappar, valfritt läge och viewportreglage. `bindEditorSurface` tar emot en vyfabrik från värden, delar samma vy och städar vid `destroy()`. Dokumentet ägs fortsatt av värden.

`@jackbox/drawing-ui/controls` samlar verktygsval, färg och inställningar i `bindEditorControls`. `getState()` ger aktuella värden, `selectTool()` och `setColor()` ändrar dem och `returnFromPicker()` återgår till föregående verktyg. Anroparen får ändringar via `onChange` och ansvarar för motorn. `destroy()` städar samtliga bindningar.

`@jackbox/drawing-ui/filter-panel` binder filterval, styrka och knappar för förhandsvisning, original och tillämpning. `render()` uppdaterar status och tillgänglighet. Anroparen äger filteroperationerna och `destroy()` tar bort lyssnare.

`@jackbox/drawing-ui/layer-panel` exporterar `renderLayerPanel` för lagerurval, synlighet, lås, opacitet, ordning och namn. Anroparen ger lagerdata, språktexter och handlingar som genomförs av motorn. Renderingen bevarar fokus när det går.

`@jackbox/drawing-ui/tool-actions` binder textplacering och pipett till canvas i fångstfasen. Anroparen tillhandahåller koordinatöversättning, textvalidering och pipetthantering. `destroy()` tar bort lyssnaren.

`@jackbox/drawing-ui/tool-settings` exporterar `bindEditorToolSettings` för bredd, fyllning, tolerans och textstorlek. Bindningen uppdaterar utdata och lämnar tolerans som ett värde mellan 0 och 1. `destroy()` tar bort lyssnarna.

`@jackbox/drawing-ui/color` exporterar `bindEditorColor` för färgväljare, snabbpalett, HEX och opacitet. Bindningen lämnar färgen som `#rrggbbaa` till anroparen. Sexsiffrig HEX bevarar alfa, ogiltig HEX markeras och ändrar inte färgen. `setColor()` kan ta emot pipettens exakta färg. `setDisabled()` och `destroy()` styr kontroller och lyssnare.

`@jackbox/drawing-ui/readonly` exporterar `bindReadonlyCanvas` för en bild utan inmatningslyssnare. Anroparen ger en renderkälla, anropar `refresh()` vid ändring och kan byta källa med `setSource()`. Uppdateringar samlas per bildruta. `destroy()` avbryter väntande rendering. Behörighet och synk tillhör anroparen.

`@jackbox/drawing-ui/tools` exporterar `bindEditorTools` för verktygsväljaren. Den validerar tillgängliga alternativ och skickar samma ändringssignal för användarval och programstyrda val. `destroy()` tar bort lyssnaren.

`@jackbox/drawing-ui/viewport` exporterar `bindEditorViewport` för zoom, panorering och återställning. Anroparen ger en viewport med normaliserade koordinater och gränser enligt ritmotorns canvasadapter. Kontrollerna använder zoom 1–4 och behåller mitten vid zoom. Anropa `refresh()` efter externa ändringar och `destroy()` vid stängning.

`@jackbox/drawing-ui/history` exporterar `bindEditorHistory` för ångra- och gör om-knappar. Anroparen skickar handlingar och uppdaterar tillgänglighet med `setAvailability()` när historiken ändras. `destroy()` tar bort lyssnarna. Bindningen lagrar ingen rithistorik och använder ingen motor.

`@jackbox/drawing-ui/mode` exporterar `bindEditorMode`, ett ramverksfritt UI-controller för enkelt/avancerat läge. Den visar eller döljer avancerade paneler, uppdaterar knapp/status med anroparens svenska och engelska labels och tar bort sin click-lyssnare genom `destroy()`. Den tar inte emot canvas eller engine och kan därför inte ändra ritning eller historik.

`@jackbox/drawing-ui/shortcuts` exporterar `bindEditorShortcuts` för den lokala genvägsprototypen enligt [ADR 0010](../../docs/decisions/0010-editor-shortcuts.md). Den översätter verktygsbokstäver och Ctrl/Cmd+Z/Y till callbacks, ignorerar redigerbara fält och har `destroy()` för att ta bort tangentlyssnaren. Den tar inte emot engine, canvas eller användartext.

Den valfria `adjustSize(direction)` får `1` för plus och `-1` för minus. Värden uppdaterar storleksreglaget och begränsar värdet till dess tillåtna intervall. Utan callback lämnas tangenterna orörda.

Webbens lokala rityta använder bindningarna för läge, historik, genvägar, verktyg, viewport och skrivskyddad förhandsvisning. Edge-proven kontrollerar verktygsväxling, pipettens återgång, zoomade koordinater, textinmatning och bevarad canvas och historik vid lägesbyte. En full editor med färgpalett, touchlayout och fullständiga paneler är fortsatt planerad. Åskådarsynk och behörigheter återstår.

Kör `pnpm --filter @jackbox/drawing-ui run check:module` för lint, typkontroll, bygge och controllerprov.

Ägare: drawing-ui. Läs AGENTS.md och dokumentationen i projektroten.
## Hjulzoom

`bindEditorViewport` kan få `wheelTarget` som canvas. Ctrl och mushjul zoomar kring pekaren inom 100–400 procent. Vanlig scroll och modifierare med Alt eller Cmd lämnas åt webbläsaren. Bindningen avregistreras med `destroy()`.

## Panorering med mellanslag

`@jackbox/drawing-ui/canvas-pan` binder Space och primärt drag till en viewport. Ge canvas fokus och använd dess förälder som `wrapper` så att panorering fångas före ritverktygen. `onChange` kan uppdatera vyreglagen. Anropa `destroy()` när vyn stängs.

## Lageråtgärder

Lagerpanelen erbjuder duplicering och borttagning på olåsta lager inom dokumentets lagergräns. Borttagning bekräftas i panelen och sista lagret kan inte tas bort. Värden skapar nytt lager-ID vid duplicering och validerar operationerna.

Om en lagerflytt gör den fokuserade knappen otillgänglig flyttas fokus till lagrets väljare. För låsta lager används låsknappen som reserv.

## Filterpanel

Filterpanelen erbjuder Invert, gråskala, sepia och kontrast. Värden styr tillgängliga förval enligt dokumentets engineVersion och äger förhandsvisning och commit.

## Pekarzoom

`@jackbox/drawing-ui/touch-viewport` exporterar `bindTouchViewport` för tvåfingers zoom och panorering. Värden måste sätta `touch-action: none` på ritytan och ge en synkron `cancelStroke` som avbryter pågående ritdrag utan commit. Bind på canvas förälder så att andra fingret fångas före ritlyssnarna. Ett kvarvarande finger efter avbrott konsumeras tills det lyfts. Mus och penna lämnas orörda. Anropa `destroy()` vid stängning. Värden äger uppdatering av reglage via `onChange`.

## Penselmarkör

bindBrushCursor(canvas, getState) visar en lokal mus- eller pennmarkör. Tillståndet anger dokumentmått, storlek i dokumentpixlar, zoom och enabled. Anropa refresh vid ändrad storlek, zoom eller verktyg och destroy när vyn stängs. Pekinmatning med fingrar visar ingen markör.

## Borttagning av filter

`bindFilterRemoval({ select, remove, onRemove, focusFallback })` binder ett val och en knapp. Anropa `refresh([{ index, label }], available)` när listan eller språket ändras. Index är positionen i hela dokumentets filterlista. Värden validerar och utför operationen samt uppdaterar listan synkront i `onRemove`. Fokus går till väljaren eller reservkontrollen när listan är tom. Anropa `destroy()` vid stängning.

## Lagerblandning

renderLayerPanel tar valfritt blend med available och översatta labels. Lager kan ange blendMode. Val på olåsta lager skickar layerBlend med layerId och blendMode. Värden validerar och återrenderar panelen. Fokus återställs via kontrollnamnet blend.

## Panelpreferenser

Panelordning och bredd binds med `@jackbox/drawing-ui/panel-order` och `panel-size`. Värden flyttar elementen, väljer CSS och lagrar valen. Återställ återgår till standardordning och normal bredd.

Lokala panelpreferenser binds med `@jackbox/drawing-ui/panel-preferences`. Värden kombinerar synlighetsval med editorläget och sköter lagring. `setPanelVisibility` flyttar fokus vid döljning. Återställ återgår till synliga paneler.

`@jackbox/drawing-ui/text-draft` binder ett lokalt textutkast till en dialog. Värden validerar text och genomför operationen först vid bekräftelse. Avbryt och destroy stänger utan commit.


indLayerTransformControls kopplar ett formulär med normaliserat centrum, rotation och skala. Värden valideras före onConfirm. Avbryt anropar onCancel utan dokumentändring. setValues återställer fälten och destroy tar bort lyssnare.


`@jackbox/drawing-ui/layer-merge-controls` binder bekräftelse för aktivt lager och direkt underliggande lager. getMergePair kräver synliga olåsta normallager med full opacitet och utan lagerriktade filter. Värden anger versionsstöd, uppdaterar kontrollen med refresh och genomför operationen i onMerge. Dialogen omprövar lagervalet före bekräftelse.

Filtermål binds med `@jackbox/drawing-ui/filter-target`. Värden lämnar lagermetadata och versionsstöd. Valet återgår till aktivt lager om hela bilden inte längre är tillgänglig. Synliga låsta lager spärrar hela bilden.
Transformreglagen kan få offsetX och offsetY som numeriska fält. De anger normaliserad flytt mellan minus ett och ett och återställs till noll. onConfirm får då offset med x och y. Utan flyttfält bevaras tidigare API.

# Lagerdragning

Lagerpanelen erbjuder ett draghandtag för olåsta lager. Dragning inom samma lista använder samma `layerReorder` som upp- och nedknapparna. Ett låst lager får inte passeras. Tangentbordsstyrning och fokusretur fortsätter via knapparna. Pekskärmar utan stöd för HTML-dragning använder också knapparna.
## Markering

`@jackbox/drawing-ui/selection` binder en lokal rektangulär markering till canvas. Kontrollen visar en streckad kontur och lämnar normaliserade koordinater, förflyttning och rotation till värden. Värden genomför dokumentoperationen. Anropa `refresh()` när vyn ändras och `destroy()` när editorn stängs.

Vid dragning inom markeringen rapporterar `onChange` den aktuella förflyttningen och `onMoveEnd` anropas när dragningen släpps. Ritytan får fokus vid markering så att tangentbordsgenvägar fungerar även efter en flytt.

Verktygstips och tangentbord använder `paintShortcutKeys` från `@jackbox/drawing-ui/shortcuts`. Markera använder M, zoom Z och lagerpanelen F7. Ctrl+Z och Ctrl+Y eller Ctrl+Skift+Z styr historiken.
