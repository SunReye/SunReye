// Houses for the Resize, Edit shape and Duplicate tests (#925), as the core stores them.
import type { Engine, Operation } from "@sunreye/scene";
import { bench, saved } from "./editor.harness.ts";

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m and its ridge 6 m high: building
 * 1, part 2, points 3–6 (north-west, south-west, south-east, north-east), edges and walls 7–10
 * (west, south, east, north), roof faces 11 (south, from edge 8) and 12 (north, from edge 10). */
export const GABLED = {
  building: 1,
  part: 2,
  points: [3, 4, 5, 6],
  west: 7,
  south: 8,
  east: 9,
  north: 10,
  faces: [11, 12],
} as const;

/** A place on the gabled house's south roof face, beside its dormer. */
export const ON_GABLED = [-3, 4.5, 2] as const;

const GABLE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** Runs `operations` on a fresh engine; one refused is the test's mistake. */
function scene(operations: readonly Operation[]): Engine {
  const { engine } = bench();

  for (const operation of operations) {
    const answer = engine.apply(operation);

    if ("refused" in answer) throw new TypeError(answer.refused.code);
  }

  return engine;
}

/** The scene after `operations`, as one stored document. */
const stored = (operations: readonly Operation[]): string => saved(scene(operations));

/** The gabled house with a Schleppgaube on its south face. */
export const dormered = (): string =>
  stored([
    GABLE,
    { op: "placeDormer", dormer: "schleppgaube", face: 11, middle: [0, 2], width: 2, depth: 1.5 },
  ]);
