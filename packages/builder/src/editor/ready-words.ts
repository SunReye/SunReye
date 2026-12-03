// The ready dormers' names (#928), by what each asks for: in the add list and in the menu alike.
import { m } from "../paraglide/messages.js";
import type { Ready } from "./ready.ts";

export const READY_WORDS = {
  "dormer.schleppgaube": m.editor_menu_dormer_schleppgaube,
  "dormer.satteldachgaube": m.editor_menu_dormer_satteldachgaube,
  "dormer.walmgaube": m.editor_menu_dormer_walmgaube,
  "dormer.flachdachgaube": m.editor_menu_dormer_flachdachgaube,
  "dormer.zwerchhaus": m.editor_menu_dormer_zwerchhaus,
} satisfies Record<Ready, () => string>;
