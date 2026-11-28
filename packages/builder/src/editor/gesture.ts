// What a drag of one of the mode's handles makes of the pointer (ADR 31, #924): the value box's
// values, and the operation they ask of the engine.
import type { Operation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import type { SnapName } from "./snap.ts";
import type { Desk, Field } from "./tool.ts";

export interface Gesture {
  readonly names: readonly Field["name"][];
  /** The values at the press, where its drag begins: 0 for what counts from the press, the size
   * the engine read for what is sized. */
  readonly start: readonly number[];
  /** The values where `ray` is now; none where it misses what the handle runs on. */
  readonly at: (ray: Ray) => readonly number[] | undefined;
  readonly operation: (values: readonly number[]) => Operation;
  /** The values snapped, unless `off`, and the snap that caught; none where it never snaps. */
  readonly snap?: (values: readonly number[], snapping: Snapping) => Caught;
}

/** What snapping a drag reads: Alt held (or Snap off), and the editor's engine reads. */
export interface Snapping {
  readonly off: boolean;
  readonly desk: Desk;
}

/** Values snapped, and the snap that caught; where it caught, the operation that is exact. */
export interface Caught {
  readonly values: readonly number[];
  readonly name?: SnapName;
  /** What to preview in place of the values' own operation: a place snapped to is handed on as
   * the engine gave it. */
  readonly operation?: Operation;
}
