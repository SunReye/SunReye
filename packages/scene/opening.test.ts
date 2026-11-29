// An opening through the typed wrapper (ADR 35): added, drawn with its finishes, struck, listed
// and refused. The engine's own cases are the crate's tests.

import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

/** A flat-roofed building whose south wall, edge 9 of part 2, runs east from (0, 0), with a
 * window in its usual size 1 m along it. */
function windowed() {
  const engine = openEngine(instance.exports);

  engine.apply({
    op: "drawRectangle",
    corners: [
      [4, -3],
      [0, 0],
    ],
    eaveHeight: 2.5,
  });

  const answer = engine.apply({
    op: "add",
    object: { kind: "opening", opening: "window" },
    place: { part: 2, edge: 9, offset: 1 },
  });

  if ("refused" in answer) throw new Error(answer.refused.code);

  return { engine, answer };
}

test("an opening is added and drawn with its finishes", () => {
  const { engine, answer } = windowed();
  const [id = 0] = answer.created;
  const mesh = answer.changed.meshes.get(id);

  expect(answer.changed.derived.get(id)).toEqual({
    kind: "opening",
    opening: "window",
    part: 2,
    edge: 9,
    offset: 1,
    width: 1.2,
    height: 1.4,
    sill: 0.9,
    light: "auto",
    at: [1, 0.9, 0],
    along: [1, 0],
    needsNewPlace: false,
  });
  // Its pane lit at night or not, by where it sits.
  expect(mesh?.finishes?.map(({ finish }) => finish)).toEqual([
    "frame",
    expect.stringMatching(/^(?:glass|lit)$/v),
  ]);
  expect(mesh?.finishes?.reduce((sum, { count }) => sum + count, 0)).toBe(mesh?.indices.length);
  // Its wall is not drawn again, and has no finishes: a host tells it from a roof face by how it
  // lies.
  expect(answer.changed.meshes.size).toBe(1);

  const wall = engine.read([9]);

  expect("refused" in wall ? undefined : wall.meshes.get(9)?.finishes).toBeUndefined();
});

test("an opening is struck, listed and refused past its wall's end", () => {
  const { engine, answer } = windowed();
  const [id = 0] = answer.created;

  expect(engine.pick({ origin: [1.3, 1.5, 5], direction: [0, 0, -1] })).toMatchObject({
    id,
    kind: "opening",
    part: 2,
  });
  expect(engine.elements().at(-1)).toEqual({
    id,
    kind: "opening",
    building: 1,
    part: 2,
    opening: "window",
  });
  expect(engine.apply({ op: "resize", id, handle: "width", value: 9 })).toEqual({
    refused: { code: "past_wall_end", ids: [id, 9] },
  });
});
