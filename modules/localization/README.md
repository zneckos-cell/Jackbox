# Språk för gästingången

`index.ts` är den publika ingången för `guestMessages` och `GuestKey`. Svenska och engelska nycklar måste matcha. Webbprovet kontrollerar även språkparet mot `Dictionary` från det gemensamma kontraktet och testar att värdena har innehåll.

Kör `pnpm --filter @jackbox/web check:module` från roten efter `pnpm build`. Kod och namn ska visas som data och aldrig infogas som HTML. Språkbyte i provet ändrar bara gränssnittet. Beständiga språkval, format för datum, tal och plural samt andra vyer återstår.
