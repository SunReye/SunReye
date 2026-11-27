// What a drag of each of the gizmo's handles makes of the pointer (ADR 31, #924): the value box's
// values, and the operation they ask of the engine. Every value counts from the press, so a
// preview's arguments run on the scene from before the drag.
import type { Id, Operation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import type { Grip, Handle, OutlineHandle } from "./gizmo.ts";
import { along, heading, onLevel } from "./rays.ts";
import { sized } from "./sizes.ts";
import { turnSnapped } from "./snap.ts";
import type { Gesture } from "./gesture.ts";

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
    start: [0],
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

/** A drag on the level `height`: how far and which way, clockwise from north, the pointer went,
 * and what `asks` the engine for that offset, x and z. */
function slid(
  height: number,
  ray: Ray,
  asks: (offset: readonly [number, number]) => Operation,
): Gesture | undefined {
  const start = onLevel(ray, height);

  if (start === undefined) return undefined;

  return {
    names: ["distance", "direction"],
    start: [0, 0],
    at: (now) => {
      const reached = onLevel(now, height);

      return reached && polar(reached[0] - start[0], reached[1] - start[1]);
    },
    operation: ([distance = 0, direction = 0]) => {
      const turn = (direction * Math.PI) / 180;

      // Plus 0: no offset is ever minus nothing.
      return asks([Math.sin(turn) * distance + 0, -Math.cos(turn) * distance + 0]);
    },
  };
}

/** The free drag: the selection moved on the gizmo's level. */
const freed = (ids: readonly Id[], { centre }: Grip, ray: Ray): Gesture | undefined =>
  slid(centre[1], ray, (offset) => ({ op: "move", ids, offset }));

/** Edit shape's drags (ADR 31): an edge's moves its two points together, a point's moves it from
 * where the engine read it. */
function outlined(handle: Readonly<OutlineHandle>, ray: Ray): Gesture | undefined {
  if (handle.handle === "line")
    return slid(handle.from[1], ray, (offset) => ({ op: "move", ids: handle.ends, offset }));

  const { id: point, at } = handle;

  return slid(at[1], ray, ([x, z]) => ({ op: "movePoint", point, to: [at[0] + x, at[2] + z] }));
}

/** The ring's drag: the angle turned about its centre since the press, clockwise from above,
 * counted on past a whole turn, snapped to the ground angles and the eave's (ADR 31). */
function turned(ids: readonly Id[], { centre, eave }: Grip, ray: Ray): Gesture | undefined {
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
    start: [0],
    at: (now) => {
      const reached = headingAt(now);

      return reached === undefined || last === undefined ? undefined : step(reached, last);
    },
    operation: ([angle = 0]) => ({ op: "rotate", ids, centre: [centre[0], centre[2]], angle }),
    snap: ([angle = 0], off) => {
      const { angle: snapped, name } = turnSnapped(angle, eave && heading(eave[0], eave[2]), off);

      return { values: [snapped], ...(name && { name }) };
    },
  };
}

/** The gesture of a press on `handle` along `ray`, moving or turning `ids` about `grip`, or
 * sizing what the handle stands on. */
export function gestureOf(
  handle: Handle,
  ray: Ray,
  ids: readonly Id[],
  grip: Grip,
): Gesture | undefined {
  if (handle.handle === "arrow") return arrowed(ids, handle, ray);

  if (handle.handle === "free") return freed(ids, grip, ray);

  if (handle.handle === "ring") return turned(ids, grip, ray);

  return handle.handle === "point" || handle.handle === "line"
    ? outlined(handle, ray)
    : sized(handle, ray);
}
