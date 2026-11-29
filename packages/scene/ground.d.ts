// Ground surfaces, fences and car places (ADR 35 *Surroundings*, *Car places*), as
// `crates/scene` stores, adds and reads them. Each is on the ground, names no building and never
// shades.

/** What a ground surface is. */
export type SurfaceFinish = "lawn" | "paving" | "driveway" | "gravel" | "path";

/** A ground surface as the engine stores and reads it, metres and degrees: from its corner, its
 * width along x and its depth along z before its rotation, clockwise from +x seen from above, 0
 * to under 360. A later one is drawn over an earlier one: the higher id over the lower. */
export interface GroundSurface {
  readonly corner: readonly [number, number];
  readonly width: number;
  readonly depth: number;
  readonly rotation: number;
  readonly finish: SurfaceFinish;
}

/** A ground surface `add` adds on the ground, its middle at its place: without a value, a lawn
 * 5 × 5 m. Refused without a positive width and depth (`invalid_number`). */
export interface AddedGroundSurface {
  readonly kind: "groundSurface";
  readonly width?: number;
  readonly depth?: number;
  readonly finish?: SurfaceFinish;
}

/** What a fence is built of: drawn with a breath of wood, a darker grey or off-white clay. */
export type FenceFinish = "wood" | "metal" | "wall";

/** A fence as the engine stores and reads it: a line on the ground through its points in order,
 * the line from each to the next under `lines`, one fewer, each point and line with an id of its
 * own, its height in metres and its finish. Its points read as `point` values and its lines as
 * `edge` values, so Edit shape moves, inserts and deletes them as a drawing's. */
export interface Fence {
  readonly points: readonly { readonly id: number; readonly x: number; readonly z: number }[];
  readonly lines: readonly number[];
  readonly height: number;
  readonly finish: FenceFinish;
}

/** A fence `add` adds on the ground: its points x and z from its place, at least two; without
 * them a straight one 5 m long along x round the place; without a height 1.2 m, wooden without a
 * finish. Refused with fewer than two points (`too_few_points`), with no positive height or two
 * points in one place (`invalid_number`). */
export interface AddedFence {
  readonly kind: "fence";
  readonly points?: readonly (readonly [number, number])[];
  readonly height?: number;
  readonly finish?: FenceFinish;
}

/** A car place as the engine stores and reads it, metres and degrees: from its corner, its width
 * along x and its length along z before its rotation, clockwise from +x seen from above. It may
 * stand under a carport, by position only. */
export interface CarPlace {
  readonly corner: readonly [number, number];
  readonly width: number;
  readonly length: number;
  readonly rotation: number;
  /** Its EVCC loadpoint device, the core's device id; the engine does not check it. */
  readonly device?: number;
  /** Its car's paint, `#rrggbb`; the host's default without. */
  readonly colour?: string;
  /** An uploaded body's SHA-256 in lowercase hex; the default body without. */
  readonly body?: string;
}

/** A car place `add` adds on the ground, its middle at its place: without a size, 2.5 × 5 m.
 * Refused without a positive size (`invalid_number`), with a colour not `#rrggbb`
 * (`invalid_colour`) or a body no SHA-256 in lowercase hex (`invalid_body`). */
export interface AddedCarPlace {
  readonly kind: "carPlace";
  readonly width?: number;
  readonly length?: number;
  readonly device?: number;
  readonly colour?: string;
  readonly body?: string;
}

/** Where a car place's car stands, while one is connected: on the ground at its centre (x, y,
 * z), its nose along the place's −z (x and z, one long), its label's anchor 2.5 m up. */
export interface Car {
  readonly at: readonly [number, number, number];
  readonly forward: readonly [number, number];
  readonly label: readonly [number, number, number];
}

/** What the engine reads of what lies on the ground, beside an obstacle. */
export type GroundValues =
  /** A ground surface as stored, and the way its width runs, one long. Its mesh is flat, a
   * centimetre over the ground. */
  | {
      readonly kind: "groundSurface";
      readonly surface: GroundSurface;
      readonly along: readonly [number, number];
    }
  /** A car place as stored, the way its width runs, and where its car stands. Its mesh is flat,
   * two centimetres over the ground, in the finish `parking`. */
  | {
      readonly kind: "carPlace";
      readonly place: CarPlace;
      readonly along: readonly [number, number];
      readonly car: Car;
    }
  /** A fence as stored. Its mesh is an upright slab along each line, from the ground to its
   * height, in the finish `trunk` (wood), `leaf` (metal) or `frame` (a wall). */
  | { readonly kind: "fence"; readonly fence: Fence };

/** Draws on a fence as a chain (ADR 31): a new last point at `to`, x and z, joined to the last by
 * a new line, one undo step; the answer names both as created. Refused on the last point's place
 * (`invalid_number`). */
export interface ExtendFence {
  readonly op: "extendFence";
  readonly fence: number;
  readonly to: readonly [number, number];
}
