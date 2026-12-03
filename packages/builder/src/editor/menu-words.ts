// The context menu's rows by their words (ADR 31 *The menu*, #1016): a verb, an add, a string, a
// device type or a plant's device by its name.
import { m } from "../paraglide/messages.js";
import { isDeviceAttach, type DeviceAttach } from "./device-actions.ts";
import { EDIT_POINTS } from "./filter.ts";
import { GROUND_WORDS } from "./ground-words.ts";
import type { Choice, Equipping, Item } from "./menu.ts";
import { READY_WORDS } from "./ready-words.ts";
import { OPENING_WORDS } from "./row-words.ts";
import {
  isStringInto,
  isWireAuto,
  isWireInto,
  type StringInto,
  type WireAuto,
  type WireInto,
} from "./wire-actions.ts";

const LABELS = {
  move: m.editor_menu_move,
  rotate: m.editor_menu_rotate,
  resize: m.editor_menu_resize,
  [EDIT_POINTS]: m.editor_menu_edit_shape,
  duplicate: m.editor_menu_duplicate,
  delete: m.editor_menu_delete,
  properties: m.editor_menu_properties,
  alignView: m.editor_menu_align_view,
  roofView: m.editor_menu_roof_view,
  insertPoint: m.editor_menu_insert_point,
  eave: m.editor_label_eave,
  gable: m.editor_line_gable,
  step: m.editor_menu_step,
  makeRoof: m.editor_menu_make_roof,
  "add.window": OPENING_WORDS.window,
  "add.frenchWindow": OPENING_WORDS.frenchWindow,
  "add.frontDoor": OPENING_WORDS.frontDoor,
  "add.garageDoor": OPENING_WORDS.garageDoor,
  "add.roofChimney": m.editor_roof_chimney,
  "add.roofWindow": m.editor_roof_window,
  "add.rackField": m.editor_rack_field,
  "add.balcony": m.editor_balcony,
  fillFace: m.editor_menu_fill_face,
  clearFace: m.editor_menu_clear_face,
  "optimizer.detach": m.editor_optimizer_detach,
  "microInverter.detach": m.editor_micro_inverter_detach,
  "wire.new": m.editor_wire_new,
  "wire.unwire": m.editor_wire_unwire,
  "wire.drop": m.editor_wire_drop,
  "wire.unwired": m.editor_wire_unwired_select,
  "wire.unwiredMicroInverters": m.editor_wire_unwired_micro_inverters_select,
  "add.equipment": m.editor_add_equipment,
  "string.none": m.editor_strings_input_empty,
  "string.new": m.editor_menu_string_new,
  line: m.editor_menu_free_roof,
  rectangle: m.editor_mode_rectangle,
  roofFromLines: m.editor_mode_roof_from_lines,
  fence: m.editor_mode_fence,
  layRow: m.editor_mode_lay_row,
  ...READY_WORDS,
  // A submenu's rows name the thing alone: "Schleppgaube", not "Schleppgaube setzen".
  "dormer.schleppgaube": m.editor_dormer_schleppgaube,
  "dormer.satteldachgaube": m.editor_dormer_satteldachgaube,
  "dormer.walmgaube": m.editor_dormer_walmgaube,
  "dormer.flachdachgaube": m.editor_dormer_flachdachgaube,
  "dormer.zwerchhaus": m.editor_dormer_zwerchhaus,
  ...GROUND_WORDS,
} satisfies Record<
  Exclude<Choice, WireInto | WireAuto | DeviceAttach | Equipping | StringInto | "confirm">,
  () => string
>;

const isLabelled = (action: Choice): action is keyof typeof LABELS => action in LABELS;

/** What a wiring or device row says, by the string, the device type or the plant's device it names. */
function wiredWords({ action, name = "" }: Item, microInverters: boolean): string | undefined {
  if (isWireInto(action)) return m.editor_wire_into({ name });

  // A type or a string is a row of its submenu: it names itself alone.
  if (isDeviceAttach(action) || isStringInto(action)) return name;

  if (action === "wire.new" && microInverters) return m.editor_wire_new_circuit();

  return isWireAuto(action) ? m.editor_wire_auto() : undefined;
}

/** An item in words: a string, a device type or a plant's device by its name. */
export function labelOf(item: Item, microInverters: boolean, wall = false): string {
  const wired = wiredWords(item, microInverters);

  if (wired !== undefined) return wired;

  // A device is stood on the ground or hung on a wall.
  if (item.action === "add.equipment")
    return wall ? m.editor_menu_sub_device_hang() : m.editor_menu_sub_device_stand();

  // An equipment object is offered by its device's name.
  return isLabelled(item.action) ? LABELS[item.action]() : (item.name ?? "");
}
