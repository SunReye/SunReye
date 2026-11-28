// What the studio's helpers draw from, in the engine's frame: east, north, up, in metres.

/** Metres: east, north, up. */
export type Point = readonly [number, number, number];

/** A flat polygon of the model, a wall's or a roof's. */
export interface Face {
  readonly surface: "wall" | "roof";
  readonly corners: readonly Point[];
  /** Its own colour, `#rrggbb`; none, its surface's tone. */
  readonly colour?: string;
}
