// The sky a point of a bake sees (ADR 35 Occlusion bake): its map read at a uv as the GPU reads
// it, between the four nearest texels.
import type { Vector2 } from "three";

/** The openness of `map`, `side`² with row 0 at v = 0, at `uv`: 0 (no sky) to 1 (all of it). */
export function openness(map: Uint8Array, side: number, uv: Readonly<Vector2>): number {
  const x = Math.min(Math.max(uv.x * side - 0.5, 0), side - 1);
  const y = Math.min(Math.max(uv.y * side - 0.5, 0), side - 1);
  const [left, bottom] = [Math.floor(x), Math.floor(y)];
  const [right, top] = [Math.min(left + 1, side - 1), Math.min(bottom + 1, side - 1)];
  const at = (column: number, row: number) => map[row * side + column] ?? 0;
  const lower = at(left, bottom) + (at(right, bottom) - at(left, bottom)) * (x - left);
  const upper = at(left, top) + (at(right, top) - at(left, top)) * (x - left);

  return (lower + (upper - lower) * (y - bottom)) / 255;
}
