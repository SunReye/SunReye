// A camera's flight to a view (ADR 35 *Motion*): about 600 ms, ADR 21's ease-in-out, turning the
// short way round. Played on the injected clock, one frame each time the host asks.
import { easeInOut } from "@sunreye/ui/motion/ease";
import type { Camera, Vec3 } from "./camera.ts";

/** How long a flight takes, in milliseconds. */
export const FLIGHT_MS = 600;

/** A flight under way. */
export interface Flight {
  readonly from: Camera;
  readonly to: Camera;
  /** When it set off, in milliseconds since 1970. */
  readonly start: number;
}

const mix = (a: number, b: number, e: number): number => a + (b - a) * e;

/** Degrees in 0 to 360. */
const turned = (degrees: number): number => ((degrees % 360) + 360) % 360;

/** Where `flight` has got to at `now`; `to` itself once it has landed. */
export function flownAt({ from, to, start }: Flight, now: number): Camera {
  const progress = (now - start) / FLIGHT_MS;

  if (progress >= 1) return to;

  const e = easeInOut(Math.max(0, progress));
  // The turn left to make, between -180° and 180°: the short way round.
  const turn = turned(to.azimuth - from.azimuth + 180) - 180;

  const target: Vec3 = [
    mix(from.target[0], to.target[0], e),
    mix(from.target[1], to.target[1], e),
    mix(from.target[2], to.target[2], e),
  ];

  return {
    ...to,
    target,
    azimuth: turned(from.azimuth + turn * e),
    elevation: mix(from.elevation, to.elevation, e),
    distance: mix(from.distance, to.distance, e),
  };
}

/** The preset views (ADR 35 *Rendering*): from each side, from above and the cube's diagonal. */
export type Preset = "north" | "east" | "south" | "west" | "top" | "isometric";

/** Where each preset stands, azimuth and elevation; top keeps the camera's turn. */
const PRESETS: Record<Preset, readonly [number | undefined, number]> = {
  north: [180, 0],
  east: [90, 0],
  south: [0, 0],
  west: [270, 0],
  top: [undefined, 90],
  isometric: [45, (Math.atan(Math.SQRT1_2) * 180) / Math.PI],
};

/** Whether `asked` names a preset. */
export const isPreset = (asked: string): asked is Preset => Object.hasOwn(PRESETS, asked);

/** `camera` turned to `preset`, round the same target at the same distance. */
export function presetOf(camera: Camera, preset: Preset): Camera {
  const [azimuth, elevation] = PRESETS[preset];

  return { ...camera, azimuth: azimuth ?? camera.azimuth, elevation };
}
