// The hip-roofed house the roof view is tested on (ADR 32 *Roof view*), in Module.
import { bench, CANVAS, saved, type Benched } from "./editor.harness.ts";

/** The fixed zones along the canvas's top and bottom, in pixels. */
export const ZONES = { top: 56, right: 0, bottom: 40, left: 0 } as const;

/** A hip-roofed house over 11 × 9 m round the origin, its eaves 5.5 m high, at 25°, its
 * overhang 0.5 m: roof faces west 11, south 12, east 13 and north 14. */
export function hipRoofHouse(): string {
  const { engine } = bench();

  engine.apply({ op: "placeTemplate", template: "hipRoofHouse", corner: [-5.5, -4.5] });

  return saved(engine);
}

export const SOUTH = 12;
export const EAST = 13;

export const SLOPE = Math.tan((25 * Math.PI) / 180);

/** The eave's height, its overhang 0.5 m out, and the ridge's. */
export const [EAVE_Y, RIDGE_Y] = [5.5 - 0.5 * SLOPE, 5.5 + 4.5 * SLOPE];

/** A place on the south face, its eave's two ends and its ridge's. */
export const ON_SOUTH = [0, EAVE_Y + 2.5 * SLOPE, 2.5] as const;

export const EAVE = [
  [-6, EAVE_Y, 5],
  [6, EAVE_Y, 5],
] as const;

export const RIDGE = [
  [-1, RIDGE_Y, 0],
  [1, RIDGE_Y, 0],
] as const;

/** Inside the east face, clear of the south face seen square on. */
export const ON_EAST = [13 / 3, (EAVE_Y * 2 + RIDGE_Y) / 3, 0] as const;

/** An editor on the hip-roofed house in Module, its canvas's zones told. */
export function onModule(opening: Benched = {}): ReturnType<typeof bench> {
  const benched = bench(hipRoofHouse(), opening);

  benched.editor.canvas({ ...CANVAS, zones: ZONES });
  benched.editor.filter(opening.filters?.[0].name ?? "module");

  return benched;
}
