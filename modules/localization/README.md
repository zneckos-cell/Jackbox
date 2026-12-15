# Språk för gästingången, ritprovet och studion

`accountMessages` och `profileMessages` innehåller kontosidans och profilens texter. `pnpm --filter @jackbox/localization run check:module` kontrollerar att samtliga språkpar har samma nycklar och att alla texter är ifyllda.

`studioMessages` och `StudioKey` innehåller språk för det tillfälliga lokala studioflödet. Svenska och engelska måste ha samma nycklar.

`index.ts` är den publika ingången för `guestMessages`, `GuestKey`, `drawingMessages` och `DrawingKey`. Svenska och engelska nycklar måste matcha. `drawingTools` anger vilka verktygsnamn väljaren använder på båda språken. Webbprovet kontrollerar även språkparet mot `Dictionary` från det gemensamma kontraktet och testar att värdena har innehåll.

Kör `pnpm --filter @jackbox/web check:module` från roten efter `pnpm build` och `pnpm --filter @jackbox/drawing-engine build`. Kod och namn ska visas som data och aldrig infogas som HTML. Språkbyte i provet ändrar bara gränssnittet. Beständiga språkval, format för datum, tal och plural samt andra vyer återstår.
