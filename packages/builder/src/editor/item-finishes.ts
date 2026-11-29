// An item's finishes and the materials its runs are drawn with (ADR 35 Look, #945, #946, #951):
// an opening's frame in clay, its panes dark or lit, an obstacle's crown and trunk in their clay
// tones, and what lies flat on the ground in its own grey.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws the materials made. */
import type { Finish } from "@sunreye/scene";
import type { MeshStandardMaterial } from "three";
import { clay, darkGlass, foliage, leaf, wood } from "../scene/materials.ts";
import { finished, PLAIN } from "./finished.ts";
import { FLAT, groundMaterials } from "./lying.ts";

/** An item's finishes, in the order of the materials its runs are drawn with. */
export const ITEM_FINISHES: readonly Finish[] = [
  "frame",
  "glass",
  "lit",
  "leaf",
  "crown",
  "trunk",
  ...FLAT,
];

/** An item's materials, by `ITEM_FINISHES`, its lit panes drawn in `pane`. */
export const itemMaterials = (pane: () => MeshStandardMaterial): MeshStandardMaterial[] =>
  [clay, darkGlass, pane, leaf, foliage, wood, ...groundMaterials()].map((made) =>
    finished(made, PLAIN),
  );
