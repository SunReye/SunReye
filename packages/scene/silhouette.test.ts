// The silhouette through the typed wrapper (ADR 37, #1002): a module's or a face's, by id, as the
// engine reads it off the scene's casters. The engine's own cases are the crates' tests.
import { expect, test } from "bun:test";
import type { Engine, Neighbour, Operation } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const MODULE = {
  kind: "module",
  name: "AIKO-A440-MAH54Db",
  pmax: 440,
  vmp: 34.38,
  imp: 12.8,
  voc: 40.82,
  isc: 13.92,
  powerCoefficient: -0.26,
  voltageCoefficient: -0.22,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.757,
  bypassDiodes: 3,
} as const;

/** A Satteldach with three modules, 15 to 17, on its south face 11. */
function house(): Engine {
  const engine = openEngine(instance.exports);

  const steps: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
    { op: "addType", type: MODULE },
    { op: "layRow", face: 11, start: [2, 6.5], end: [4.4, 6.5] },
  ];

  for (const step of steps) {
    const answer = engine.apply(step);

    if ("refused" in answer) throw new Error(answer.refused.code);
  }

  return engine;
}

/** A wall 9 m tall and 10 m long 3 m south of the house, a neighbour's face. */
const WALL: Neighbour = {
  id: "DEHE0001",
  faces: [
    [
      [0, 0, 11],
      [10, 0, 11],
      [10, 9, 11],
      [0, 9, 11],
    ],
  ],
  shown: "shown",
};

/** The node at `elevation` and `azimuth` of a grid 2° apart, azimuths from north (−180) round
 * through east and elevations from 0 to 90. */
const nodeAt = (shade: Uint8Array, columns: number, elevation: number, azimuth: number) =>
  shade[(elevation / 2) * columns + (azimuth + 180) / 2];

const silhouetteOf = (engine: Readonly<Engine>, id: number) => {
  const found = engine.silhouette(id);

  if ("refused" in found) throw new Error(found.refused.code);

  return found;
};

test("a module's or a face's silhouette crosses under its id, its shade a Uint8Array on the sky grid", () => {
  const engine = house();

  engine.surround([WALL]);

  for (const id of [15, 11]) {
    const found = silhouetteOf(engine, id);

    expect(found.id).toBe(id);
    expect([found.columns, found.rows]).toEqual([180, 46]);
    expect(found.shade).toBeInstanceOf(Uint8Array);
    expect(found.shade.length).toBe(found.columns * found.rows);
    // The wall 4.5 m south closes the low south sky and not the high; the north is behind the roof.
    expect(nodeAt(found.shade, found.columns, 20, 0)).toBe(100);
    expect(nodeAt(found.shade, found.columns, 80, 0)).toBe(0);
    expect(nodeAt(found.shade, found.columns, 10, 180)).toBe(255);
  }
});

test("an id that is no element, or no module or face, is refused", () => {
  const engine = house();

  expect(engine.silhouette(999)).toEqual({ refused: { code: "unknown_id", ids: [999] } });
  expect(engine.silhouette(14)).toEqual({ refused: { code: "wrong_kind", ids: [14] } });
});
