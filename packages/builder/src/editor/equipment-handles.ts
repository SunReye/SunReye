// An equipment object's handle on its wall (ADR 34, #980). In Move one on its front slides it
// along its wall, and not up it: it hangs by ADR 35's rule. It has none in any other mode, as it
// is never turned or sized. It stands where the engine reads it, and the engine keeps what a
// drag asks on its wall. Loads no three.js.
import type { EquipmentValues, Id } from "@sunreye/scene";
import type { Mode } from "./filter.ts";
import type { OpeningHandle } from "./opening-handles.ts";

/** The handles of `mode` on the equipment object `id` as the engine reads it; none in a mode that
 * has none for it, and none on one whose wall is gone. */
export function equipmentHandles(
  mode: Mode,
  id: Id,
  { at, along, out, width, height, depth }: EquipmentValues,
): readonly OpeningHandle[] {
  if (mode !== "move" || at === undefined || along === undefined || out === undefined) return [];

  const run = width / 2;

  return [
    {
      handle: "slide",
      id,
      at: [
        at[0] + along[0] * run + out[0] * depth,
        at[1] + height / 2,
        at[2] + along[1] * run + out[1] * depth,
      ],
      along: [along[0], 0, along[1]],
      up: false,
    },
  ];
}
