// Equipment objects at a wall spot (ADR 35 *A wall spot*, #979): "Hinzufügen" on a wall's menu
// offers one while the plant has a device of a kind without an object, in the Equipment filter
// and beside Dach's openings; where several are left a second menu chooses one, by its device's
// name and its kind. It stands at the spot's place along the wall or is not added, the menu saying
// why in its place: it is never moved elsewhere to fit.
import type { Hit } from "@sunreye/scene";
import type { EquipmentOffer } from "./equipment-adding.ts";
import type { Item, Menu } from "./menu.ts";
import { kindWords } from "./row-words.ts";

/** An equipment object asked for at a wall spot, its device still to choose. */
export const ADD_EQUIPMENT = "add.equipment";

/** What a right click that struck `hit` offers: an equipment object on a wall while `left` has
 * a device to place, else, where the filter `picked` equipment, why none is offered. */
export function spotMenu(
  hit: Hit | undefined,
  left: readonly EquipmentOffer[],
  picked: boolean,
): readonly { readonly action: typeof ADD_EQUIPMENT; readonly why?: "no_device" }[] {
  if (hit?.wallSpot === undefined) return [];

  if (left.length > 0) return [{ action: ADD_EQUIPMENT }];

  return picked ? [{ action: ADD_EQUIPMENT, why: "no_device" }] : [];
}

/** The second menu: each device and kind left, by the device's name and the kind. */
export const chooser = (left: readonly EquipmentOffer[]): readonly Item[] =>
  left.map(({ action, name, kind }) => ({ action, name: `${name} · ${kindWords(kind)}` }));

/** The items of `menu` with why `chosen` was refused in its place. */
export const refusedIn = ({ items }: Menu, chosen: string, why: Item["why"]): readonly Item[] =>
  items.map((item) =>
    item.action === chosen && why !== undefined ? { action: item.action, why } : item,
  );
