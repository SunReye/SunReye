// A house with openings for the opening tests (#945): the gabled house round the origin, its
// south wall, edge 8, running east along z = 4 from x = -5, 3 m high under its eave.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import type { Operation } from "@sunreye/scene";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { documentOf } from "./editor.harness.ts";
import { micro } from "./resize.harness.ts";

export const GABLE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** The house's building, its part and its south wall's edge; the first opening added is 13. */
export const HOUSE = { building: 1, part: 2, south: 8, west: 7, first: 13 } as const;

/** A window in its usual size on the south wall, from x = -0.6 to x = 0.6, 0.9 m to 2.3 m up. */
const WINDOW: Operation = {
  op: "add",
  object: { kind: "opening", opening: "window" },
  place: { part: 2, edge: 8, offset: 4.4 },
};

/** The gabled house without openings. */
export const bare = (): string => documentOf(GABLE);

/** The gabled house with the window, opening 13, then `more`. */
export const windowed = (...more: readonly Operation[]): string =>
  documentOf(GABLE, WINDOW, ...more);

/** A place on the window's pane, and places on the south wall east of it. */
export const ON_PANE = [0.3, 1.5, 4.012] as const;
export const BESIDE = [1, 1.5, 4] as const;
export const ON_WALL = [3, 1.5, 4] as const;

/** The Moves `calls` began or previewed: each its offset, x and z, and its way up, to the
 * micrometre; no way up where none was asked for. */
export const movesOf = (calls: readonly Call[]): (number | undefined)[][] =>
  calls.flatMap((call) => {
    const operation = call.name === "begin" || call.name === "preview" ? call.args[0] : undefined;

    if (operation?.op !== "move") return [];

    const [x, z] = operation.offset;

    return [[micro(x), micro(z), operation.up === undefined ? undefined : micro(operation.up)]];
  });

/** The Equipment level's row of the grid object, which a scene with a building always has (#983). */
export const GRID_ROW = {
  id: 0,
  kind: "grid",
  name: "grid",
  number: 1,
  depth: 0,
  pickable: true,
} as const;
