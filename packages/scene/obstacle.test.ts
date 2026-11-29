// An obstacle through the typed wrapper (ADR 35): added at a ground spot, drawn with its finishes,
// struck, listed, resized and refused. The engine's own cases are the crate's tests.

import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

test("a tree is added with its middle at the ground spot, drawn as a trunk and a crown", () => {
  const engine = openEngine(instance.exports);

  const answer = engine.apply({
    op: "add",
    object: { kind: "obstacle", obstacle: { kind: "tree", crown: "conifer" } },
    place: { ground: [3, 4] },
  });

  if ("refused" in answer) throw new Error(answer.refused.code);

  expect(answer.created).toEqual([1]);
  expect(answer.changed.derived.get(1)).toEqual({
    kind: "obstacle",
    obstacle: { kind: "tree", crown: "conifer", centre: [3, 4], radius: 2, height: 8 },
    along: [1, 0],
  });
  expect(answer.changed.meshes.get(1)?.finishes?.map(({ finish }) => finish)).toEqual([
    "trunk",
    "crown",
  ]);
  expect(engine.elements()).toEqual([{ id: 1, kind: "obstacle", building: 1, obstacle: "tree" }]);
  expect(engine.pick({ origin: [3, 20, 4], direction: [0, -1, 0] })).toMatchObject({
    id: 1,
    kind: "obstacle",
    building: 1,
    part: 1,
  });
});

test("a box is resized by its depth, and a crown that would reach the ground is refused", () => {
  const engine = openEngine(instance.exports);

  engine.apply({
    op: "add",
    object: { kind: "obstacle", obstacle: { kind: "box" } },
    place: { ground: [0, 0] },
  });

  const resized = engine.apply({ op: "resize", id: 1, handle: "depth", value: 3 });

  expect("refused" in resized ? undefined : resized.changed.derived.get(1)).toMatchObject({
    obstacle: { depth: 3 },
  });
  expect(
    engine.apply({
      op: "add",
      object: { kind: "obstacle", obstacle: { kind: "tree", radius: 4, height: 8 } },
      place: { ground: [0, 0] },
    }),
  ).toEqual({ refused: { code: "crown_on_ground", ids: [] } });
});
