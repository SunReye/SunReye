// Where a pointer's ray is on what a handle runs on (ADR 31): along a line, on a level, on an upright plane, and
// which way a plan direction heads. Loads no three.js.
import type { Ray, Vec3 } from "./camera.ts";

/** How far along the line from `from` in `axis` the ray passes nearest it; none for a ray along
 * the line. */
export function along({ origin, direction }: Ray, from: Vec3, axis: Vec3): number | undefined {
  const w: Vec3 = [from[0] - origin[0], from[1] - origin[1], from[2] - origin[2]];
  const b = axis[0] * direction[0] + axis[1] * direction[1] + axis[2] * direction[2];
  const d = axis[0] * w[0] + axis[1] * w[1] + axis[2] * w[2];
  const e = direction[0] * w[0] + direction[1] * w[1] + direction[2] * w[2];
  const square = 1 - b * b;

  return square < 1e-9 ? undefined : (b * e - d) / square;
}

/** Where `ray` meets the level `height` above the ground, x and z; none for one that misses it. */
export function onLevel(
  { origin, direction }: Ray,
  height: number,
): readonly [number, number] | undefined {
  const far = (height - origin[1]) / direction[1];

  if (!Number.isFinite(far) || far <= 0) return undefined;

  return [origin[0] + direction[0] * far, origin[2] + direction[2] * far];
}

/** Where `ray` meets the upright plane through `at` that runs level along `axis`, 1 long: metres
 * along it from `at`, and metres up; none for a ray that misses it. */
export function onUpright(
  { origin, direction }: Ray,
  at: Vec3,
  axis: Vec3,
): readonly [number, number] | undefined {
  const facing = direction[2] * axis[0] - direction[0] * axis[2];
  const far = ((at[2] - origin[2]) * axis[0] - (at[0] - origin[0]) * axis[2]) / facing;

  if (!Number.isFinite(far) || far <= 0) return undefined;

  const [x, z] = [origin[0] + direction[0] * far - at[0], origin[2] + direction[2] * far - at[2]];

  return [x * axis[0] + z * axis[2], origin[1] + direction[1] * far - at[1]];
}

/** Degrees clockwise seen from above from north to the plan direction `x`, `z`. */
export const heading = (x: number, z: number): number => (Math.atan2(x, -z) * 180) / Math.PI;
