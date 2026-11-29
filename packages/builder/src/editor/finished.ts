// How the editor's model draws a surface's material (ADR 35 Look): both sides, flat, a wall a hair
// back in depth, faded at half opacity round the roof view's face.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws the material it makes. */
import { DoubleSide, type MeshStandardMaterial } from "three";

/** Neither a wall nor faded: an item's finishes. */
export const PLAIN = { wall: false, faded: false } as const;

/** The clay a surface is drawn in. The crate promises no winding, so both sides are drawn with
 * the normal of the side seen, and a wall lies a hair back in depth: its top edge is laid in its
 * roof's plane, and would show through it as a line. */
export function finished(
  make: () => MeshStandardMaterial,
  { wall, faded }: { wall: boolean; faded: boolean },
): MeshStandardMaterial {
  const material = make();

  material.flatShading = true;
  material.side = DoubleSide;

  if (wall) {
    material.polygonOffset = true;
    material.polygonOffsetFactor = 1;
    material.polygonOffsetUnits = 4;
  }

  if (faded) {
    material.transparent = true;
    material.opacity = 0.5;
    material.depthWrite = false;
  }

  return material;
}
