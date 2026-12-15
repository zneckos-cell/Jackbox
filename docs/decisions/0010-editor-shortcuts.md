# ADR 0010 · Tangentbordsgenvägar i ritprovet

**Status: FÖRSLAG för den lokala editorn; utvärdera med användare före produktlåsning.**

## Kontext

Kravet D01 omfattar alla grundverktyg, och `DRAWING_ENGINE.md` beskriver korta genvägar som ett förslag. Webbprovet har redan Ctrl/Cmd+Z och Ctrl/Cmd+Y men saknar återanvändbar tangenthantering för verktygsval. Textfält får inte fånga ritkommandon.

## Val för prototypen

* `P` penna, `B` pensel, `E` sudd, `G` fyllning, `I` pipett, `L` linje, `R` rektangel, `O` ellips och `T` text.
* Ctrl/Cmd+Z ångrar. Ctrl/Cmd+Y och Ctrl/Cmd+Shift+Z gör om. Genvägar med Alt, skiftmodifierade verktygsbokstäver och andra okända kombinationer lämnas åt webbläsaren.
* Ignorera verktygs- och historikgenvägar i input, textarea, select, contenteditable och role=textbox. Applikationen kan även ange ett modalblock, exempelvis när rensningsdialogen är öppen.
* Genvägshanteraren tar emot callbacks och äger ingen motor, canvas, fokustillstånd eller användartext. Konsumenten ansvarar för lokal verktygsväxling och avregistrering.

## Alternativ och följder

* Enbart Ctrl/Cmd+Z och Y undviker konflikter men gör verktygsväxling långsammare. Dokumenterade bokstavsknappar är lätta att upptäcka och följer befintligt förslag.
* Enkelbokstavsknappar kan kollidera med framtida webbläsar- eller hjälpgenvägar. De körs bara när fokus inte är i ett redigerbart fält och är inte ett server- eller spelkommando.
* Detta är en lokal prototyp och ändrar inte ritoperationernas kontrakt. Testa svensk/engelsk editor, textinmatning och tangentbordsläsbarhet innan produktbeslut.
