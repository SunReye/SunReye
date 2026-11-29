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

/** What the engine reads of what lies on the ground, beside an obstacle. */
export type GroundValues =
  /** A ground surface as stored, and the way its width runs, one long. Its mesh is flat, a
   * centimetre over the ground. */
  {
    readonly kind: "groundSurface";
    readonly surface: GroundSurface;
    readonly along: readonly [number, number];
  };
