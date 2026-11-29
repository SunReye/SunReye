// The handles an item has of its own (ADR 35): an opening's and a balcony's on their wall, a roof
// chimney's on its face, an obstacle's on the ground. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { BalconyValues, Derived, Id, Reading } from "@sunreye/scene";
import { balconyHandles } from "./balcony-handles.ts";
import { roofHandles, type Chimney, type Window } from "./roof-handles.ts";
import type { Mode } from "./filter.ts";
import type { Handle } from "./gizmo.ts";
import { obstacleHandles, type ObstacleValue } from "./obstacle-handles.ts";
import { openingHandles, type Opening } from "./opening-handles.ts";

/** What has handles of its own: an item on a wall, a roof chimney or window, or an obstacle. */
export type Own = Opening | BalconyValues | Chimney | Window | ObstacleValue;

const OWN = new Set<string>([
  "opening",
  "balcony",
  "roofChimney",
  "roofWindow",
  "obstacle",
] satisfies Own["kind"][]);

const isOwn = (value: Derived | undefined): value is Own =>
  value !== undefined && OWN.has(value.kind);

/** The one item `ids` name, an opening, a balcony, a roof chimney or window or an obstacle, as `reading`
 * reads it; none for anything else. */
export function itemOf(
  { derived }: Reading,
  ids: readonly Id[],
): { readonly id: Id; readonly value: Own } | undefined {
  const [id] = ids;
  const value = id === undefined || ids.length > 1 ? undefined : derived.get(id);

  return id !== undefined && isOwn(value) ? { id, value } : undefined;
}

/** The handles of `mode` on the item `id`. */
export function itemHandles(mode: Mode, id: Id, value: Own): readonly Handle[] {
  if (value.kind === "opening") return openingHandles(mode, id, value);

  if (value.kind === "balcony") return balconyHandles(mode, id, value);

  return value.kind === "roofChimney" || value.kind === "roofWindow"
    ? roofHandles(mode, id, value)
    : obstacleHandles(mode, id, value);
}
