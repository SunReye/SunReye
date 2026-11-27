// What a drag of each of the gizmo's handles makes of the pointer (ADR 31, #924): the value box's
// values, and the operation they ask of the engine. Every value counts from the press, so a
// preview's arguments run on the scene from before the drag.
import type { Id, Operation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import type { Grip, Handle } from "./gizmo.ts";
import { along, heading, onLevel } from "./rays.ts";
import type { Field } from "./tool.ts";

export interface Gesture {
  readonly names: readonly Field["name"][];
  /** The values where `ray` is now; none where it misses what the handle runs on. */
  readonly at: (ray: Ray) => readonly number[] | undefined;
  readonly operation: (values: readonly number[]) => Operation;
}

/** An arrow's drag: the distance along it the pointer went. */
function arrowed(
  ids: readonly Id[],
  { from, to }: Readonly<Extract<Handle, { handle: "arrow" }>>,
  ray: Ray,
): Gesture | undefined {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const axis = [(to[0] - from[0]) / length, 0, (to[2] - from[2]) / length] as const;
  const start = along(ray, from, axis);

  if (start === undefined) return undefined;

  return {
    names: ["distance"],
    at: (now) => {
      const reached = along(now, from, axis);

      return reached === undefined ? undefined : [reached - start];
    },
    operation: ([distance = 0]) => ({
      op: "move",
      ids,
      offset: [axis[0] * distance, axis[2] * distance],
    }),
  };
}

/** How far and which way the plan offset `x`, `z` goes. */
const polar = (x: number, z: number): readonly number[] => [
  Math.hypot(x, z),
  x === 0 && z === 0 ? 0 : heading(x, z),
];

/** The free drag: how far and which way, clockwise from north, the pointer went on the gizmo's
 * level. */
function freed(ids: readonly Id[], { centre }: Grip, ray: Ray): Gesture | undefined {
  const start = onLevel(ray, centre[1]);

  if (start === undefined) return undefined;

  return {
    names: ["distance", "direction"],
    at: (now) => {
      const reached = onLevel(now, centre[1]);

      return reached && polar(reached[0] - start[0], reached[1] - start[1]);
    },
    operation: ([distance = 0, direction = 0]) => {
      const turn = (direction * Math.PI) / 180;

      return {
        op: "move",
        ids,
        offset: [Math.sin(turn) * distance, -Math.cos(turn) * distance],
      };
    },
  };
}

/** The ring's drag: the angle turned about its centre since the press, clockwise from above,
 * counted on past a whole turn. */
function turned(ids: readonly Id[], { centre }: Grip, ray: Ray): Gesture | undefined {
  const headingAt = (now: Ray): number | undefined => {
    const reached = onLevel(now, centre[1]);

    return reached && heading(reached[0] - centre[0], reached[1] - centre[2]);
  };

  let last = headingAt(ray);
  let total = 0;

  /** The turn on to `reached` from `before`, the shorter way round. */
  const step = (reached: number, before: number): readonly number[] => {
    total += ((((reached - before) % 360) + 540) % 360) - 180;
    last = reached;

    return [total];
  };

  if (last === undefined) return undefined;

  return {
    names: ["angle"],
    at: (now) => {
      const reached = headingAt(now);

      return reached === undefined || last === undefined ? undefined : step(reached, last);
    },
    operation: ([angle = 0]) => ({ op: "rotate", ids, centre: [centre[0], centre[2]], angle }),
  };
}

/** The gesture of a press on `handle` along `ray`, moving or turning `ids` about `grip`. */
export function gestureOf(
  handle: Handle,
  ray: Ray,
  ids: readonly Id[],
  grip: Grip,
): Gesture | undefined {
  if (handle.handle === "arrow") return arrowed(ids, handle, ray);

  return handle.handle === "free" ? freed(ids, grip, ray) : turned(ids, grip, ray);
}

/** Every value 0: where a drag begins. */
export const zeros = (gesture: Gesture): readonly number[] => gesture.names.map(() => 0);
