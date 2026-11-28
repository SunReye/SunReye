// A drag on a level that counts how far and which way the pointer went (ADR 31, #924), and what
// snapping it asks (#938): the place that is dragged goes to the points, middles and lines in
// reach, and the drag's values are the offset that reaches it.
import type { Flat, Id, Operation } from "@sunreye/scene";
import type { Caught, Snapping } from "./gesture.ts";
import { snappedAt } from "./pen.ts";
import { heading } from "./rays.ts";

/** How far and which way the plan offset `x`, `z` goes. */
export const polar = (x: number, z: number): readonly number[] => [
  Math.hypot(x, z),
  x === 0 && z === 0 ? 0 : heading(x, z),
];

/** The plan offset of `distance` metres in `direction` degrees clockwise from north. */
export function offsetOf([distance = 0, direction = 0]: readonly number[]): readonly [
  number,
  number,
] {
  const turn = (direction * Math.PI) / 180;

  // Plus 0: no offset is ever minus nothing.
  return [Math.sin(turn) * distance + 0, -Math.cos(turn) * distance + 0];
}

/** What a slide drags: the place `base` that snaps, on level `height`, and what asks the engine
 * for an offset; `put` asks it for a place, as exact as snapping found it. */
export interface Slide {
  readonly height: number;
  readonly base: Flat;
  readonly asks: (offset: readonly [number, number]) => Operation;
  readonly put?: (place: Flat) => Operation;
  /** Edges that are no candidates: those of the point dragged. */
  readonly skip?: readonly Id[];
}

/** `values` snapped: `base` moved by them goes to what is in reach on the ground. */
export function slideSnapped(
  { height, base, asks, put, skip }: Slide,
  values: readonly number[],
  { off, desk }: Snapping,
): Caught {
  const [x, z] = offsetOf(values);

  const at = snappedAt([base[0] + x, base[1] + z], { standing: "ground", height }, desk, {
    off,
    ...(skip && { skip }),
  });

  if (at.name === undefined) return { values };

  const offset = [at.place[0] - base[0], at.place[1] - base[1]] as const;

  return {
    values: polar(...offset),
    name: at.name,
    operation: put ? put(at.place) : asks(offset),
  };
}
