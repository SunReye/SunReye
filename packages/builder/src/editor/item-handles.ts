// The handles an item has of its own (ADR 35): an opening's, a balcony's and an equipment object's on their wall, a roof
// chimney's on its face, and on the ground an obstacle's, a ground surface's, a car place's and a
// fence's. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { BalconyValues, Derived, EquipmentValues, Id, Reading } from "@sunreye/scene";
import { balconyHandles } from "./balcony-handles.ts";
import { equipmentHandles } from "./equipment-handles.ts";
import { roofHandles } from "./roof-handles.ts";
import { isSizedRoofItem, type SizedRoofValue } from "./roof-kinds.ts";
import { EDIT_POINTS, type Mode } from "./filter.ts";
import type { Handle } from "./gizmo.ts";
import { groundHandles, isGround, type GroundValue } from "./ground-handles.ts";
import { openingHandles, type Opening } from "./opening-handles.ts";

/** What has handles of its own: an item on a wall, a roof chimney or window, or what stands on
 * the ground. */
export type Own = Opening | BalconyValues | EquipmentValues | SizedRoofValue | GroundValue;

const ON_WALLS = new Set<string>(["opening", "balcony", "equipment"] satisfies Own["kind"][]);

const isOwn = (value: Derived | undefined): value is Own =>
  value !== undefined && (ON_WALLS.has(value.kind) || isSizedRoofItem(value) || isGround(value));

/** The one item `ids` name, an opening, a balcony, a roof chimney or window or what stands on
 * the ground, as `reading` reads it; none for anything else, and a fence in Edit shape, whose
 * points are handles as a drawing's. */
export function itemOf(
  { derived }: Reading,
  ids: readonly Id[],
  mode: Mode,
): { readonly id: Id; readonly value: Own } | undefined {
  const [id] = ids;
  const value = id === undefined || ids.length > 1 ? undefined : derived.get(id);

  if (value?.kind === "fence" && mode === EDIT_POINTS) return undefined;

  return id !== undefined && isOwn(value) ? { id, value } : undefined;
}

/** The handles of `mode` on the item `id`. */
export function itemHandles(mode: Mode, id: Id, value: Own): readonly Handle[] {
  if (value.kind === "opening") return openingHandles(mode, id, value);

  if (value.kind === "balcony") return balconyHandles(mode, id, value);

  if (value.kind === "equipment") return equipmentHandles(mode, id, value);

  return isSizedRoofItem(value) ? roofHandles(mode, id, value) : groundHandles(mode, id, value);
}
