// The context menu's rows by their words (ADR 31 *The menu*, #1016): a verb, an add, a string, a
// device type or a plant's device by its name.
import { m } from "../paraglide/messages.js";
import { isDeviceAttach, type DeviceAttach } from "./device-actions.ts";
import { EDIT_POINTS } from "./filter.ts";
import { GROUND_MENU_WORDS } from "./ground-words.ts";
import type { Choice, Equipping, Item } from "./menu.ts";
import { READY_WORDS } from "./ready-words.ts";
import { isWireAuto, isWireInto, type WireAuto, type WireInto } from "./wire-actions.ts";

const LABELS = {
  move: m.editor_menu_move,
  rotate: m.editor_menu_rotate,
  resize: m.editor_menu_resize,
  [EDIT_POINTS]: m.editor_menu_edit_shape,
  duplicate: m.editor_menu_duplicate,
  delete: m.editor_menu_delete,
  properties: m.editor_menu_properties,
  alignView: m.editor_menu_align_view,
  insertPoint: m.editor_menu_insert_point,
  step: m.editor_menu_step,
  makeRoof: m.editor_menu_make_roof,
  "add.window": m.editor_menu_add_window,
  "add.frenchWindow": m.editor_menu_add_french_window,
  "add.frontDoor": m.editor_menu_add_front_door,
  "add.garageDoor": m.editor_menu_add_garage_door,
  "add.roofChimney": m.editor_menu_add_roof_chimney,
  "add.roofWindow": m.editor_menu_add_roof_window,
  "add.rackField": m.editor_menu_add_rack_field,
  "add.balcony": m.editor_menu_add_balcony,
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
  ...READY_WORDS,
  ...GROUND_MENU_WORDS,
} satisfies Record<Exclude<Choice, WireInto | WireAuto | DeviceAttach | Equipping>, () => string>;

const isLabelled = (action: Choice): action is keyof typeof LABELS => action in LABELS;

/** An item in words: a string, a device type or a plant's device by its name. */
export function labelOf({ action, name = "" }: Item, microInverters: boolean): string {
  if (isWireInto(action)) return m.editor_wire_into({ name });

  if (isDeviceAttach(action))
    return action.startsWith("microInverter.")
      ? m.editor_micro_inverter_attach({ name })
      : m.editor_optimizer_attach({ name });

  if (action === "wire.new" && microInverters) return m.editor_wire_new_circuit();

  if (isWireAuto(action)) return m.editor_wire_auto();

  // An equipment object is offered by its device's name.
  return isLabelled(action) ? LABELS[action]() : name;
}
