# 0042 · Rektangulärt urval i riteditorn

## Beslut

Ritmotorn får en versionsstyrd urvalsoperation för flytt, rotation, radering och kopiering till ett nytt lager. Koordinater och förflyttning normaliseras mot dokumentet. Förhandskonturen och urvalet är lokala i editorn tills användaren tillämpar en operation.

## Alternativ och konsekvenser

Enbart lagertransform flyttar hela lagret och uppfyller därför inte behovet av att redigera en del av bilden. En extern bild från urklipp skulle bryta mot tävlingsreglerna. Urvalet arbetar med dokumentets egna lager och servern kontrollerar lagerrättigheter. Kopierade lager ärver källans lagerinställningar och filter och omfattas av den befintliga lagergränsen.

Operationen införs i motorversion 0.16. Äldre dokument behåller sin ursprungliga version. Rotation använder närmaste pixel och kan klippa innehåll vid bildkanten.
