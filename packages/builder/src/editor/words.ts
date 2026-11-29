// The editor's words for why something is refused or warned of (#908 *Refusal codes*): every
// code of the engine, and the editor's own, in German and English.
import { m } from "../paraglide/messages.js";
import type { Locale } from "../paraglide/runtime.js";
import type { Why } from "./menu.ts";

const WORDS = {
  collapsing_face: m.editor_refusal_collapsing_face,
  crossing_face: m.editor_refusal_crossing_face,
  drag_running: m.editor_refusal_drag_running,
  duplicate_id: m.editor_refusal_duplicate_id,
  fixed_face: m.editor_refusal_fixed_face,
  id_beyond_counter: m.editor_refusal_id_beyond_counter,
  invalid_colour: m.editor_refusal_invalid_colour,
  invalid_name: m.editor_refusal_invalid_name,
  invalid_number: m.editor_refusal_invalid_number,
  malformed_document: m.editor_refusal_malformed_document,
  negative_overhang: m.editor_refusal_negative_overhang,
  no_base_edge: m.editor_refusal_no_base_edge,
  no_drag: m.editor_refusal_no_drag,
  no_outline: m.editor_refusal_no_outline,
  nothing_to_redo: m.editor_refusal_nothing_to_redo,
  nothing_to_undo: m.editor_refusal_nothing_to_undo,
  off_face: m.editor_refusal_off_face,
  other_operation: m.editor_refusal_other_operation,
  overhang_shrunk: m.editor_refusal_overhang_shrunk,
  overlapping_part: m.editor_refusal_overlapping_part,
  touching_building: m.editor_refusal_touching_building,
  unknown_field: m.editor_refusal_unknown_field,
  unknown_format_version: m.editor_refusal_unknown_format_version,
  unknown_id: m.editor_refusal_unknown_id,
  wrong_kind: m.editor_refusal_wrong_kind,
  one_object: m.editor_refusal_one_object,
  roof_not_here: m.editor_refusal_roof_not_here,
} satisfies Record<Why, typeof m.editor_refusal_wrong_kind>;

/** Why, in the app's language or `locale`. */
export const worded = (why: Why, locale?: Locale): string =>
  WORDS[why]({}, locale === undefined ? {} : { locale });
