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

test("a car place reads where its car stands, and takes its device, colour and body by set", () => {
  const engine = openEngine(instance.exports);

  engine.apply({ op: "add", object: { kind: "carPlace" }, place: { ground: [0, 0] } });

  const set = engine.apply({ op: "set", ids: [1], property: "device", value: 3 });

  if ("refused" in set) throw new Error(set.refused.code);

  expect(set.changed.derived.get(1)).toEqual({
    kind: "carPlace",
    place: { corner: [-1.25, -2.5], width: 2.5, length: 5, rotation: 0, device: 3 },
    along: [1, 0],
    car: { at: [0, 0, 0], forward: [0, -1], label: [0, 2.5, 0] },
  });
  expect(engine.apply({ op: "set", ids: [1], property: "body", value: "x" })).toEqual({
    refused: { code: "invalid_body", ids: [1] },
  });
});

test("a fence is drawn on as a chain and reads its points and lines as a drawing's", () => {
  const engine = openEngine(instance.exports);

  engine.apply({
    op: "add",
    object: {
      kind: "fence",
      points: [
        [0, 0],
        [4, 0],
      ],
    },
    place: { ground: [0, 0] },
  });

  const answer = engine.apply({ op: "extendFence", fence: 1, to: [4, 3] });

  if ("refused" in answer) throw new Error(answer.refused.code);

  expect(answer.created).toEqual([5, 6]);
  expect(answer.changed.derived.get(5)).toEqual({ kind: "point", x: 4, z: 3 });
  expect(answer.changed.derived.get(6)).toEqual({ kind: "edge", from: 3, to: 5, length: 3 });
  expect(answer.changed.meshes.get(1)?.finishes?.map(({ finish }) => finish)).toEqual(["trunk"]);
});
