// Why the engine refused or warned, and the limits a plant is over (ADRs 31, 34), as
// `crates/scene` gives them.

import type { Id } from "./names.d.ts";

/** Why the engine refused, for the host to word. */
export type Code =
  | "above_wall_top"
  | "across_strings"
  | "collapsing_face"
  | "crossed_setback"
  | "crossing_face"
  | "crown_on_ground"
  | "door_off_ground"
  | "drag_running"
  | "device_placed"
  | "duplicate_id"
  | "fixed_face"
  | "grid_stays"
  | "id_beyond_counter"
  | "inside_building"
  | "invalid_body"
  | "invalid_colour"
  | "invalid_key"
  | "invalid_name"
  | "invalid_number"
  | "lacking_input"
  | "malformed_document"
  | "micro_inverter_on_no_circuit"
  | "micro_inverter_over_input_current"
  | "micro_inverter_over_input_voltage"
  | "micro_inverter_over_window"
  | "micro_inverter_under_start_voltage"
  | "micro_inverter_under_window"
  | "mixed_module_type"
  | "module_has_device"
  | "module_has_micro_inverter"
  | "module_wired"
  | "modules_left_over"
  | "modules_removed"
  | "negative_overhang"
  | "no_base_edge"
  | "no_drag"
  | "no_equal_cut"
  | "no_free_input"
  | "no_module_type"
  | "no_outline"
  | "no_ready_roof"
  | "no_room"
  | "no_unwired_module"
  | "nothing_to_redo"
  | "nothing_to_undo"
  | "off_face"
  | "off_railing"
  | "on_no_input"
  | "open_part"
  | "optimizer_over_input_current"
  | "optimizer_over_input_power"
  | "optimizer_over_input_voltage"
  | "other_operation"
  | "over_circuit_count"
  | "over_maximum_current"
  | "over_maximum_voltage"
  | "over_window"
  | "overhang_shrunk"
  | "overlapping_balcony"
  | "overlapping_module"
  | "overlapping_opening"
  | "overlapping_part"
  | "overlapping_roof_item"
  | "past_wall_end"
  | "pitched_face"
  | "rows_touch"
  | "scene_wired"
  | "too_few_points"
  | "too_many_modules"
  | "type_in_use"
  | "touching_building"
  | "against_building"
  | "under_start_voltage"
  | "under_window"
  | "unequal_strings"
  | "unknown_field"
  | "unknown_format_version"
  | "unknown_id"
  | "wrong_kind";

/** The codes of a limit the plant is over, which only the check tells (ADR 34): they carry
 * figures, so a host words them apart from a refusal's. */
export type CheckCode = Extract<
  Code,
  | "lacking_input"
  | "micro_inverter_on_no_circuit"
  | "micro_inverter_over_input_current"
  | "micro_inverter_over_input_voltage"
  | "micro_inverter_over_window"
  | "micro_inverter_under_start_voltage"
  | "micro_inverter_under_window"
  | "on_no_input"
  | "optimizer_over_input_current"
  | "optimizer_over_input_power"
  | "optimizer_over_input_voltage"
  | "over_circuit_count"
  | "over_maximum_current"
  | "over_maximum_voltage"
  | "over_window"
  | "under_start_voltage"
  | "under_window"
  | "unequal_strings"
>;

/** A code and the elements it is about: why a call was refused or what it warned of. */
export interface Notice {
  readonly code: Exclude<Code, CheckCode>;
  readonly ids: readonly Id[];
}

/** A limit the plant is over, which warns and never refuses (ADR 34). `ids` are the strings it
 * concerns, those in parallel on an input for the input's; an optimizer's names its string, where
 * its modules are in one, then the optimizer; a micro-inverter's names its AC circuit, where it is
 * on one, then the micro-inverter; a circuit's count names the circuit. `device` and `input` are
 * where strings are wired, as far as they name them. The figure is volts, amperes, watts or a
 * count, as the limit is: the string's cold open-circuit voltage against the inverter's maximum,
 * its cold open-circuit voltage against the input's start voltage, its hot peak voltage under the
 * window, its cold peak over it, the strings' summed short-circuit current over the input's
 * maximum, an optimizer's modules' cold open-circuit voltage on one input, short-circuit current
 * and peak power over its input maximums, a micro-inverter's modules' the same against its
 * input's maximum voltage and current, start voltage and window, and a circuit's count of
 * micro-inverters over the smallest most its types allow. */
export interface Check {
  readonly code: CheckCode;
  readonly ids: readonly Id[];
  readonly device?: number;
  readonly input?: number;
  readonly figure?: number;
  readonly limit?: number;
}
