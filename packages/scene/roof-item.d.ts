// Roof items (ADR 35): what `add` adds of one, and what the engine reads of it beside `Derived`
// in `engine.d.ts`.

import type { Position } from "./engine.d.ts";
import type { Id } from "./names.d.ts";

/** A roof chimney `add` adds, 0.6 m by 0.6 m and 1 m high where a size is left out: an upright
 * box on a roof face, level, its width across the slope and its depth along the fall line, its
 * height over the roof where its upper side meets it. */
export interface AddedChimney {
  readonly kind: "roofChimney";
  readonly width?: number;
  readonly depth?: number;
  readonly height?: number;
}

/** A roof item only a place: its face's part and its plan position on it. */
export interface RoofItemValues {
  readonly kind: "roofItem";
  readonly part: Id;
  readonly face: Id;
  readonly centre: readonly [number, number];
  readonly needsNewPlace: boolean;
}

/** A roof chimney: an upright box on a roof face. Its mesh is under its id; a ray strikes it as a
 * `roofItem`. */
export interface RoofChimneyValues {
  readonly kind: "roofChimney";
  readonly part: Id;
  readonly face: Id;
  /** Its plan position, x and z: its height is its face's there. */
  readonly centre: readonly [number, number];
  /** Level, across the slope, then along the fall line, and its height over the roof where its
   * upper side meets it. */
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** Degrees turned in its face, clockwise seen from above with the eave below. On a level face
   * the eave is its laying frame's: its longest edge. */
  readonly turn: number;
  /** Its foot on the roof, from its own lower left, counter-clockwise seen from above: its
   * width runs from the first corner to the second, its depth from the second to the third. None
   * where its face is gone. */
  readonly footing?: readonly [Position, Position, Position, Position];
  /** The height of its level top. */
  readonly top?: number;
  /** Its face is gone, or no longer holds it wholly. */
  readonly needsNewPlace: boolean;
}
