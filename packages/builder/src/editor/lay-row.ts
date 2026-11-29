// Lay row (ADR 31, #957): Module's mode for laying modules on the roof face selected. A press on
// it begins a drag of a row from there, each move shows the row to where the pointer is on the
// roof, and the release lays it as one undo step; a tap lays one module. A refused preview keeps
// the last valid row. Without a face selected a click selects what it strikes, as Select's does.
import type { Id, Operation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import { NOTHING, type ChosenMode, type Desk, type Pointed } from "./mode.ts";

type Place = readonly [number, number];

/** The roof face selected, alone; none otherwise. */
function faceOf({ selection, reads }: Desk): Id | undefined {
  const [face, ...more] = selection;

  if (face === undefined || more.length > 0) return undefined;

  const reading = reads.read([face]);

  return "refused" in reading || reading.derived.get(face)?.kind !== "face" ? undefined : face;
}

/** Where `ray` strikes the scene, x and z; none where it strikes nothing. */
function struck(ray: Ray, { reads }: Desk): Place | undefined {
  const hit = reads.pick(ray);

  return hit === null || "refused" in hit ? undefined : [hit.at[0], hit.at[2]];
}

/** A row in its field's orientation, else portrait. */
const rowOf = (face: Id, start: Place, end: Place): Operation => ({
  op: "layRow",
  face,
  start,
  end,
});

export function layRow(): ChosenMode {
  /** The pointer that went down and the row it began; none outside a drag. */
  let held: { readonly id: number; readonly face: Id; readonly start: Place } | undefined;

  /** A left press: a row begun on the face selected, else what it strikes selected. */
  function pressed({ id, ray }: Pointed, desk: Desk): void {
    const face = faceOf(desk);
    const start = struck(ray, desk);

    if (face === undefined || start === undefined) desk.click(ray, false);
    else if (desk.drag.begin(rowOf(face, start, start))) held = { id, face, start };
  }

  return {
    pointer: (input, desk) => {
      if (input.phase === "down") {
        // A second pointer while a row is held lays nothing of its own.
        if (input.button === 0 && held === undefined) pressed(input, desk);

        return;
      }

      if (held?.id !== input.id) return;

      const { face, start } = held;

      if (input.phase === "move") {
        const end = struck(input.ray, desk);

        if (end !== undefined) desk.drag.preview(rowOf(face, start, end));

        return;
      }

      held = undefined;

      if (input.phase === "up") desk.drag.commit();
      else desk.drag.cancel();
    },
    escape: (desk) => {
      if (held === undefined) return false;

      held = undefined;
      desk.drag.cancel();

      return true;
    },
    shown: NOTHING,
  };
}
