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

/** Two dormers side by side on the gabled house's south face, west and east of its middle: parts
 * 13 and 23, each with its walls and roof face. */
export const DORMERS = {
  west: { part: 13, meshes: [18, 19, 20, 21, 22] },
  east: { part: 23, meshes: [28, 29, 30, 31, 32] },
} as const;

/** A place on the west dormer's roof. */
export const ON_WEST_DORMER = [-2, 4.8, 2] as const;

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

const dormerAt = (x: number): Operation => ({
  op: "placeDormer",
  dormer: "schleppgaube",
  face: 11,
  middle: [x, 2],
  width: 2,
  depth: 1.5,
});

/** The gabled house with two Schleppgauben on its south face, 2 m apart. */
export const twoDormers = (): string => stored([GABLE, dormerAt(-2), dormerAt(2)]);

/** House A of the selecting tests and a neighbour 0.4 m east of it: building 12, walls 18–21,
 * roof face 22. */
export const NEIGHBOUR = { building: 12, meshes: [18, 19, 20, 21, 22] } as const;

export const neighbours = (): string =>
  stored([
    {
      op: "drawRectangle",
      corners: [
        [-2, 2],
        [2, -1],
      ],
      eaveHeight: 3,
    },
    {
      op: "drawRectangle",
      corners: [
        [2.4, 2],
        [6, -1],
      ],
      eaveHeight: 3,
    },
  ]);

/** The gabled house, still from its recipe. */
export const gabled = (): string => stored([GABLE]);

/** The gabled house shaped by hand: the same house without its recipe, which a typed pitch
 * drops. */
export const handmade = (): string =>
  stored([GABLE, { op: "setPitch", face: 11, pitch: 36.86989764584402 }]);

/** The L-house template round the origin: building 1, the house part 2 and its wing, part 13.
 * The house's south edge, 8, runs on into a step: it is no handle of the L-house's size. */
export const L_HOUSE = { building: 1, part: 2, step: 8, east: 9 } as const;

export const ON_L_HOUSE = [-3, 7, -1] as const;

export const lHouse = (): string =>
  stored([{ op: "placeTemplate", template: "lHouse", corner: [-6, -6] }]);

/** The gabled house with a Schleppgaube on its south face. */
export const dormered = (): string => stored([GABLE, dormerAt(0)]);
