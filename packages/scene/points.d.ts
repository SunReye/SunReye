// The operations on one point of a drawing, a wall line or a fence (ADR 31), as `crates/scene`
// reads them: beside `Operation` in `operation.d.ts`.

import type { Id } from "./names.d.ts";

/** Deletes, inserts or moves one point. */
export type PointOperation =
  | {
      /** Joins the two edges at a point: the first by direction keeps its id, and faces that rose
       * from the two merge, the larger keeping its id. */
      readonly op: "deletePoint";
      readonly point: Id;
    }
  | {
      /** Splits an edge with a new point: the start piece keeps the edge's id. */
      readonly op: "insertPoint";
      readonly edge: Id;
      /** Metres from the edge's start, inside the edge. */
      readonly offset: number;
    }
  | {
      /** A point on a base edge moves that edge and its faces keep their pitch; a point on a
       * computed line keeps its height and its faces' pitches are solved. */
      readonly op: "movePoint";
      readonly point: Id;
      /** x and z. */
      readonly to: readonly [number, number];
    };
