// The ready shapes' names (#928), by what each asks for: in the add list and in the menu alike.
import { m } from "../paraglide/messages.js";
import type { Ready } from "./ready.ts";

export const READY_WORDS = {
  "roof.satteldach": m.editor_roof_satteldach,
  "roof.pultdach": m.editor_roof_pultdach,
  "roof.flachdach": m.editor_roof_flachdach,
  "roof.walmdach": m.editor_roof_walmdach,
  "roof.zeltdach": m.editor_roof_zeltdach,
  "roof.mansarddach": m.editor_roof_mansarddach,
  "roof.mansardwalmdach": m.editor_roof_mansardwalmdach,
  "roof.tonnendach": m.editor_roof_tonnendach,
  "roof.versetztesPultdach": m.editor_roof_versetztes_pultdach,
  "roof.sheddach": m.editor_roof_sheddach,
  "roof.schmetterlingsdach": m.editor_roof_schmetterlingsdach,
  "roof.schleppdach": m.editor_roof_schleppdach,
  "roof.flachdachMitAttika": m.editor_roof_flachdach_mit_attika,
  "roof.krueppelwalmdach": m.editor_roof_krueppelwalmdach,
  "dormer.schleppgaube": m.editor_menu_dormer_schleppgaube,
  "dormer.satteldachgaube": m.editor_menu_dormer_satteldachgaube,
  "dormer.walmgaube": m.editor_menu_dormer_walmgaube,
  "dormer.flachdachgaube": m.editor_menu_dormer_flachdachgaube,
  "dormer.zwerchhaus": m.editor_menu_dormer_zwerchhaus,
} satisfies Record<Ready, () => string>;
