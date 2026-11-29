// Surfaces as the scene draws them (ADR 35 Look). Pure: no DOM.
import type { Face } from "./geometry.ts";
import { normal } from "./vector.ts";

/** Whether a face lies level: a flat roof. */
export function level(face: Face): boolean {
  return normal(face.corners)[2] > 0.99;
}
