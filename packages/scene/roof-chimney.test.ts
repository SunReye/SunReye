// A roof chimney through the typed wrapper (ADR 35): added at a face spot and on a face, drawn as
// clay, struck, listed, moved and refused off its face. The engine's own cases are the crate's.

import { expect, test } from "bun:test";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

/** A flat-roofed building over x 0 to 4 and z −3 to 0, 2.5 m high, and its roof face's id. */
function flat() {
  const engine = openEngine(instance.exports);

  engine.apply({
    op: "drawRectangle",
    corners: [
      [4, -3],
      [0, 0],
    ],
    eaveHeight: 2.5,
  });

  const face = engine.elements().find(({ kind }) => kind === "face")?.id ?? 0;

  return { engine, face };
}

test("a roof chimney is added at a face spot, drawn as clay, struck and listed", () => {
  const { engine, face } = flat();
  const hit = engine.pick({ origin: [2, 10, -1.5], direction: [0, -1, 0] });

  if (hit === null || "refused" in hit) throw new Error("the roof is not struck");

  const answer = engine.apply({
    op: "add",
    object: { kind: "roofChimney" },
    place: { part: hit.part, face: hit.id, centre: [hit.at[0], hit.at[2]] },
  });

  if ("refused" in answer) throw new Error(answer.refused.code);

  const [id = 0] = answer.created;

  expect(hit.id).toBe(face);
  expect(answer.changed.derived.get(id)).toMatchObject({
    kind: "roofChimney",
    face,
    centre: [2, -1.5],
    width: 0.6,
    depth: 0.6,
    height: 1,
    top: 3.5,
    needsNewPlace: false,
  });
  expect(answer.changed.meshes.get(id)?.finishes).toEqual([{ finish: "frame", count: 30 }]);
  expect(engine.pick({ origin: [2, 10, -1.5], direction: [0, -1, 0] })).toMatchObject({
    id,
    kind: "roofItem",
  });
  expect(engine.elements().at(-1)).toEqual({ id, kind: "roofChimney", building: 1, part: 2 });
});

test("a roof chimney on a face takes its middle, moves in it and is refused off it", () => {
  const { engine, face } = flat();
  const answer = engine.apply({ op: "add", object: { kind: "roofChimney" }, place: { on: face } });

  if ("refused" in answer) throw new Error(answer.refused.code);

  const [id = 0] = answer.created;

  expect(answer.changed.derived.get(id)).toMatchObject({ centre: [2, -1.5] });
  expect(engine.apply({ op: "move", ids: [id], offset: [9, 0] })).toEqual({
    refused: { code: "off_face", ids: [id, face] },
  });
  expect(engine.apply({ op: "resize", id, handle: "depth", value: 1 })).not.toHaveProperty(
    "refused",
  );
});
