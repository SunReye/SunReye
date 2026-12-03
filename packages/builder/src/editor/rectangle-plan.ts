// Gebäude zeichnen's plan (ADR 31, amended 2026-12-02): the wall two clicks set, the rectangle its
// depth makes, the ready roof standing on it, and the value box's fields, all as numbers on the
// ground.
import type { Id, Operation } from "@sunreye/scene";
import type { Field, Waits } from "./mode.ts";
import type { Level } from "./pen.ts";

export type PlaceRoof = Extract<Operation, { readonly op: "placeRoof" }>;

/** The dormer a rectangle on a roof face makes, matching a drawn building's Satteldach. No
 * chooser changes it: the engine keeps no dormer's kind for Reshape to change. */
const DORMER = "satteldachgaube";

/** The walls' top a building is drawn with; its roof takes the engine's 35°, given no top or
 * pitch. The roof chooser and the building's page change them (ADR 35). */
const EAVE_HEIGHT = 3;

/** How far a typed value may lie from the exact one shown and still be it, untouched: the box
 * shows metres to the centimetre and degrees to the tenth. */
export const UNTOUCHED = { metres: 0.005, degrees: 0.05 };

export type Place = readonly [number, number];

const DEGREES = 180 / Math.PI;

/** Degrees clockwise from north, seen from above, of the plan direction `[x, z]`: north is −z. */
const headingOf = ([x, z]: Place): number => (Math.atan2(x, -z) * DEGREES + 360) % 360;

/** The plan direction `heading` degrees clockwise from north, one long. */
const alongOf = (heading: number): Place => [
  Math.sin(heading / DEGREES),
  -Math.cos(heading / DEGREES),
];

const minus = (to: Place, from: Place): Place => [to[0] - from[0], to[1] - from[1]];

/** A wall from `from` to `to`: its length, the direction along it, one long, and the direction
 * square to it that `placeRoof` turns its depth to: a quarter clockwise seen from above. */
export function wallOf(from: Place, to: Place) {
  const [x, z] = minus(to, from);
  const length = Math.hypot(x, z);
  const along: Place = length > 0 ? [x / length, z / length] : [0, 0];
  const square: Place = [-along[1], along[0]];

  return { length, along, square };
}

/** How far `at` lies from the wall `from`–`to`, square to it: on its `square` side above zero. */
export function depthAt(from: Place, to: Place, at: Place): number {
  const { square } = wallOf(from, to);
  const [x, z] = minus(at, from);

  return x * square[0] + z * square[1];
}

/** The rectangle on the wall `from`–`to` reaching `depth` square to it: its corners in the order
 * drawn. */
export function cornersOf(from: Place, to: Place, depth: number): readonly Place[] {
  const { square } = wallOf(from, to);
  const off = (place: Place): Place => [place[0] + square[0] * depth, place[1] + square[1] * depth];

  return [from, to, off(to), off(from)];
}

/** The ready roof standing on the rectangle on the wall `from`–`to`, `depth` square to it. A
 * Satteldach's eaves run along its width, so the wall is its width; its corner is the one the
 * width runs from with the depth to its right, as `placeRoof` turns it. */
export function placing(from: Place, to: Place, depth: number): PlaceRoof {
  const { length, along } = wallOf(from, to);

  const [corner, x, z]: [Place, number, number] =
    depth > 0 ? [from, along[0], along[1]] : [to, -along[0], -along[1]];

  return {
    op: "placeRoof",
    roof: "satteldach",
    corner,
    width: length,
    depth: Math.abs(depth),
    eaveHeight: EAVE_HEIGHT,
    turn: (Math.atan2(z, x) * DEGREES + 360) % 360,
  };
}

/** `typed` where it differs from the exact `shown` by more than the box rounds, else `shown`. */
export const exactly = (typed: number, shown: number | undefined, within: number): number =>
  shown !== undefined && Math.abs(typed - shown) <= within ? shown : typed;

/** The clicks set, and what the next one sets. */
export const WAITS = ["corner", "wall", "depth"] as const satisfies readonly Waits[];

/** The values of the step the `clicks` are at with the pointer at `at`, exact: the wall's length
 * and heading, or the depth. */
export function fieldsOf(clicks: readonly Place[], at: Place): readonly Field[] {
  const [from, to] = clicks;

  if (from === undefined) return [];

  if (to === undefined) {
    return [
      { name: "length", value: Math.hypot(...minus(at, from)) },
      { name: "direction", value: headingOf(minus(at, from)) },
    ];
  }

  return [{ name: "depth", value: Math.abs(depthAt(from, to, at)) }];
}

/** The outline the `clicks` draw with the pointer at `at`: the wall, then the rectangle. */
export function outlineOf(
  clicks: readonly Place[],
  at: Place | undefined,
): readonly Place[] | undefined {
  const [from, to] = clicks;

  if (from === undefined || at === undefined) return undefined;

  return to === undefined ? [from, at] : cornersOf(from, to, depthAt(from, to, at));
}

/** The wall's end `values` set from `from`, untouched ones as `exact`; none where it has no
 * length. */
export function typedEnd(
  from: Place,
  values: readonly number[],
  exact: readonly number[] | undefined,
): Place | undefined {
  const length = exactly(values[0] ?? NaN, exact?.[0], UNTOUCHED.metres);
  const heading = exactly(values[1] ?? NaN, exact?.[1], UNTOUCHED.degrees);
  const along = alongOf(heading);

  return length > 0 && Number.isFinite(heading)
    ? [from[0] + along[0] * length, from[1] + along[1] * length]
    : undefined;
}

/** `at` taken onto the line through `from` along `[start, end]`: a wall on a roof face runs along
 * its eave. */
export function alongLine(from: Place, [start, end]: readonly [Place, Place], at: Place): Place {
  const { along } = wallOf(start, end);
  const [x, z] = minus(at, from);
  const length = x * along[0] + z * along[1];

  return [from[0] + along[0] * length, from[1] + along[1] * length];
}

/** The dormer standing on roof face `face` over the rectangle on the wall `from`–`to`, `depth`
 * square to it: the wall its width, the depth up the face, its middle the rectangle's. */
export function dormerOn(face: Id, from: Place, to: Place, depth: number): Operation {
  const { square } = wallOf(from, to);
  // Halfway along the wall, then half the depth square to it.
  const middle = (axis: 0 | 1): number => (from[axis] + to[axis]) / 2 + (square[axis] * depth) / 2;

  return {
    op: "placeDormer",
    dormer: DORMER,
    face,
    middle: [middle(0), middle(1)],
    width: wallOf(from, to).length,
    depth: Math.abs(depth),
  };
}

/** The outline's height where it is drawn on a roof face; none on the ground. */
export const heightOf = (level: Level): { readonly height?: number } =>
  level.standing === "ground" ? {} : { height: level.height };
