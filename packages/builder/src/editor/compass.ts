// The compass's needle (ADR 32 *A compass*, #1020): where north, −z, lies on the screen as the
// camera is turned, from the camera's right and up.
import type { Camera } from "./camera.ts";

const RADIANS = Math.PI / 180;

/** Where north lies on `camera`'s screen, in degrees clockwise from up, 0 to 360. */
export function needleOf({ azimuth, elevation }: Pick<Camera, "azimuth" | "elevation">): number {
  const [a, e] = [azimuth * RADIANS, elevation * RADIANS];
  // North against the camera's right, (cos a, 0, −sin a), and its up, (−sin a·sin e, cos e, −cos a·sin e).
  const degrees = Math.atan2(Math.sin(a), Math.cos(a) * Math.sin(e)) / RADIANS;

  return (degrees + 360) % 360;
}
