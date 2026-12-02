// "My house is here" (ADR 33): where a click on a canvas lands on the ground, for the aerial image
// under tracing, in scene metres (+x east, −z north).
import { onGround, rayThrough, type Camera, type Canvas, type Pixel } from "./camera.ts";

/** The ground under `pixel` of a canvas `size` seen through `camera`, as x and z; none for a pixel
 * above the horizon. */
export function groundAt(
  camera: Camera,
  size: Canvas,
  pixel: Pixel,
): readonly [number, number] | undefined {
  return onGround(rayThrough(camera, size, pixel));
}
