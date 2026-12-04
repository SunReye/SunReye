// An item's finishes and the materials its runs are drawn with (ADR 35 Look, #945, #946, #951):
// an opening's frame in clay, its panes dark or lit, an obstacle's crown and trunk in their clay
// tones, existing PV's field dark (#949), and what lies flat on the ground in its own grey.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws the materials made. */
import type { Finish } from "@sunreye/scene";
import type { MeshStandardMaterial } from "three";
import { clay, darkGlass, field, foliage, leaf, wood } from "../scene/materials.ts";
import { weatherFinish } from "../scene/weathered.ts";
import { finished, PLAIN } from "./finished.ts";
import { FLAT, groundMaterials } from "./ground-layers.ts";

/** An item's finishes, in the order of the materials its runs are drawn with. */
export const ITEM_FINISHES: readonly Finish[] = [
  "frame",
  "glass",
  "lit",
  "leaf",
  "crown",
  "trunk",
  "module",
  ...FLAT,
];

/** An item's materials, by `ITEM_FINISHES`, its lit panes drawn in `pane`. */
export const itemMaterials = (pane: () => MeshStandardMaterial): MeshStandardMaterial[] =>
  [clay, darkGlass, pane, leaf, foliage, wood, field, ...groundMaterials()].map((made) =>
    finished(made, PLAIN),
  );

/** Darkens ground-surface finishes while wet and whitens them under lying snow (ADR 23). */
export function weatherGround(
  materials: readonly MeshStandardMaterial[],
  next: { readonly wet: number; readonly snow: boolean },
): void {
  const firstGround = ITEM_FINISHES.length - FLAT.length;

  for (const material of materials.slice(firstGround)) weatherFinish(material, next);
}
