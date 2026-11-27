// Ready shapes' test scene (#928): a detached house with a sloped south face, the ready roofs
// in their lists' order and what an editor applied.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import type { ReadyRoof } from "@sunreye/scene";
import { bench, saved, type Bench } from "./editor.harness.ts";

export const ROOFS: readonly ReadyRoof[] = [
  "satteldach",
  "pultdach",
  "flachdach",
  "walmdach",
  "zeltdach",
  "mansarddach",
  "mansardwalmdach",
  "tonnendach",
  "versetztesPultdach",
  "sheddach",
  "schmetterlingsdach",
  "schleppdach",
  "flachdachMitAttika",
  "krueppelwalmdach",
];

/** The operations applied. */
export const applied = (calls: Bench["calls"]): unknown[] =>
  calls.flatMap(({ name, args }) => (name === "apply" ? [args[0]] : []));

/** A detached house's document: its south face rises from z = 4 to its ridge at z = 0. */
export function house(): string {
  const { engine } = bench();

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  return saved(engine);
}

/** A place on the house's south roof face, 1 m in from its eave at x = 1. */
export const ON_SOUTH = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
