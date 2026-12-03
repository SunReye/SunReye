// The editor's words for why something is refused or warned of (#908 *Refusal codes*): every
// code of the engine, and the editor's own, in German and English.
import { m } from "../paraglide/messages.js";
import type { RailingSide } from "@sunreye/scene";
import type { Locale } from "../paraglide/runtime.js";
import type { Why } from "./menu.ts";
import type { Unkept } from "./session.ts";
import type { FaceCount } from "./face-counts.ts";

const WORDS = {
  above_wall_top: m.editor_refusal_above_wall_top,
  across_strings: m.editor_refusal_across_strings,
  collapsing_face: m.editor_refusal_collapsing_face,
  crossing_face: m.editor_refusal_crossing_face,
  crossed_setback: m.editor_refusal_crossed_setback,
  crown_on_ground: m.editor_refusal_crown_on_ground,
  door_off_ground: m.editor_refusal_door_off_ground,
  drag_running: m.editor_refusal_drag_running,
  device_placed: m.editor_refusal_device_placed,
  no_device: m.editor_add_equipment_none,
  duplicate_id: m.editor_refusal_duplicate_id,
  fixed_face: m.editor_refusal_fixed_face,
  grid_stays: m.editor_refusal_grid_stays,
  id_beyond_counter: m.editor_refusal_id_beyond_counter,
  inside_building: m.editor_refusal_inside_building,
  invalid_body: m.editor_refusal_invalid_body,
  invalid_colour: m.editor_refusal_invalid_colour,
  invalid_key: m.editor_refusal_invalid_key,
  invalid_name: m.editor_refusal_invalid_name,
  invalid_number: m.editor_refusal_invalid_number,
  malformed_document: m.editor_refusal_malformed_document,
  mixed_module_type: m.editor_refusal_mixed_module_type,
  module_has_device: m.editor_refusal_module_has_device,
  module_has_micro_inverter: m.editor_refusal_module_has_micro_inverter,
  module_wired: m.editor_refusal_module_wired,
  modules_left_over: m.editor_refusal_modules_left_over,
  modules_removed: m.editor_refusal_modules_removed,
  negative_overhang: m.editor_refusal_negative_overhang,
  no_base_edge: m.editor_refusal_no_base_edge,
  no_drag: m.editor_refusal_no_drag,
  no_equal_cut: m.editor_refusal_no_equal_cut,
  no_free_input: m.editor_refusal_no_free_input,
  no_module_type: m.editor_refusal_no_module_type,
  no_outline: m.editor_refusal_no_outline,
  no_ready_roof: m.editor_refusal_no_ready_roof,
  no_room: m.editor_refusal_no_room,
  no_unwired_module: m.editor_refusal_no_unwired_module,
  nothing_to_redo: m.editor_refusal_nothing_to_redo,
  nothing_to_undo: m.editor_refusal_nothing_to_undo,
  off_face: m.editor_refusal_off_face,
  off_railing: m.editor_refusal_off_railing,
  open_part: m.editor_refusal_open_part,
  other_operation: m.editor_refusal_other_operation,
  overhang_shrunk: m.editor_refusal_overhang_shrunk,
  overlapping_opening: m.editor_refusal_overlapping_opening,
  overlapping_balcony: m.editor_refusal_overlapping_balcony,
  overlapping_module: m.editor_refusal_overlapping_module,
  overlapping_roof_item: m.editor_refusal_overlapping_roof_item,
  overlapping_part: m.editor_refusal_overlapping_part,
  past_wall_end: m.editor_refusal_past_wall_end,
  pitched_face: m.editor_refusal_pitched_face,
  rows_touch: m.editor_refusal_rows_touch,
  scene_wired: m.editor_refusal_scene_wired,
  too_few_points: m.editor_refusal_too_few_points,
  too_many_modules: m.editor_refusal_too_many_modules,
  type_in_use: m.editor_refusal_type_in_use,
  touching_building: m.editor_refusal_touching_building,
  against_building: m.editor_refusal_against_building,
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

/** Why a Save was not kept, in the app's language or `locale`: how many modules need a new
 * place and on which roof faces where it names them, else the core's code in the host's words
 * (`refusal`), else that the core was not reached. */
export function unkeptWords(
  { problem }: Unkept,
  misplaced: readonly FaceCount[] | undefined,
  refusal: (code: string) => string,
  locale?: Locale,
): string {
  const options = locale === undefined ? {} : { locale };

  if (misplaced !== undefined && misplaced.length > 0) {
    const count = misplaced.reduce((sum, { modules }) => sum + modules, 0);

    if (misplaced.some(({ side, rackField }) => side !== undefined || rackField !== undefined)) {
      const places = misplaced.map((place) => placeWords(place, locale)).join(", ");

      return m.editor_save_misplaced_places({ count, places }, options);
    }

    const faces = misplaced.map(({ number }) => number).join(", ");

    return m.editor_save_misplaced({ count, faces }, options);
  }

  return problem === undefined ? m.editor_save_lost({}, options) : refusal(problem);
}

const SIDES = {
  front: m.editor_railing_front,
  left: m.editor_railing_left,
  right: m.editor_railing_right,
} satisfies Record<RailingSide, typeof m.editor_railing_front>;

/** Where a field lies, by its number among its building's roof faces or balconies, as the Save's
 * refusal and the inspector say it: a roof face, or a side of a balcony's railing. */
export function placeWords(
  { number, side, rackField }: Pick<FaceCount, "number" | "side" | "rackField">,
  locale?: Locale,
): string {
  const options = locale === undefined ? {} : { locale };

  if (rackField !== undefined) return m.editor_place_rack({ number }, options);

  return side === undefined
    ? m.editor_place_face({ number }, options)
    : m.editor_place_railing({ number, side: SIDES[side]({}, options) }, options);
}

/** A module's orientations as the inspector offers them, in the language spoken now. */
export const orientationChoices = (): readonly {
  readonly value: "portrait" | "landscape";
  readonly label: string;
}[] => [
  { value: "portrait", label: m.editor_orientation_portrait() },
  { value: "landscape", label: m.editor_orientation_landscape() },
];
