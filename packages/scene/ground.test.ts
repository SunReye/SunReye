// Ground surfaces, fences and car places through the typed wrapper (ADR 35): added on the ground,
// drawn with their finishes, struck and listed. The engine's own cases are the crate's tests.

import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

test("a ground surface is added with its middle at the ground spot, drawn flat in its finish", () => {
  const engine = openEngine(instance.exports);

  const answer = engine.apply({
    op: "add",
    object: { kind: "groundSurface", finish: "paving" },
    place: { ground: [3, 4] },
  });

  if ("refused" in answer) throw new Error(answer.refused.code);

  expect(answer.changed.derived.get(1)).toEqual({
    kind: "groundSurface",
    surface: {
      corner: [0.5, 1.5],
      width: 5,
      depth: 5,
      rotation: 0,
      finish: "paving",
    },
    along: [1, 0],
  });
  expect(answer.changed.meshes.get(1)?.finishes?.map(({ finish }) => finish)).toEqual(["paving"]);
  expect(engine.elements()).toEqual([{ id: 1, kind: "groundSurface", building: 1 }]);
  expect(engine.pick({ origin: [3, 20, 4], direction: [0, -1, 0] })).toMatchObject({
    id: 1,
    kind: "groundSurface",
  });
});
