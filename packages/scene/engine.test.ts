// The geometry engine through its typed wrapper (ADRs 30, 31): load, one operation, one drag, save. The
// engine's own cases are the crate's tests; these prove the path through the WASM artifact.

import { expect, test } from "bun:test";
import type { Operation, Refused } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const EMPTY = '{"version":1,"nextId":1,"scene":{"buildings":[]}}';

const RECTANGLE: Operation = {
  op: "drawRectangle",
  corners: [
    [4, -3],
    [0, 0],
  ],
  eaveHeight: 2.5,
};

const ROOF = {
  positions: new Float32Array([4, 2.5, -3, 0, 2.5, -3, 0, 2.5, 0, 4, 2.5, 0]),
  indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
};

test("an engine loads a document, draws a rectangle and saves", () => {
  const engine = openEngine(instance.exports);

  expect(engine.load(EMPTY)).toEqual({
    created: [],
    deleted: [],
    changed: { meshes: new Map(), derived: new Map() },
    warnings: [],
  });

  const answer = engine.apply(RECTANGLE);

  if ("refused" in answer) throw new Error(answer.refused.code);

  expect(answer.created).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(answer.deleted).toEqual([]);
  expect(answer.warnings).toEqual([]);
  expect([...answer.changed.meshes.keys()]).toEqual([7, 8, 9, 10, 11]);
  expect(answer.changed.meshes.get(11)).toEqual(ROOF);
  expect(answer.changed.derived.get(2)).toEqual({
    kind: "part",
    eaveHeight: 2.5,
    ridgeHeight: 2.5,
  });
  expect(answer.changed.derived.get(11)).toEqual({ kind: "face", pitch: 0, area: 12 });
  expect(answer.changed.derived.get(8)).toEqual({ kind: "edge", length: 3 });

  const saved = engine.save();

  expect(saved).toStartWith('{"version":1,"nextId":12,"scene":{"buildings":[{"id":1,');

  const again = openEngine(instance.exports);

  expect(again.load(saved)).toMatchObject({ created: answer.created, deleted: [] });
  expect(again.save()).toBe(saved);
  expect(again.read([11])).toEqual({
    meshes: new Map([[11, ROOF]]),
    derived: new Map([[11, { kind: "face", pitch: 0, area: 12 }]]),
  });
});

/** As much of an answer as these tests read. */
interface Drawn {
  readonly changed: {
    readonly meshes: {
      readonly get: (id: number) => { readonly positions: ArrayLike<number> } | undefined;
    };
  };
}

/** The roof face's first corner's x in an answer, or the code it was refused with. */
const east = (answer: Drawn | Refused) =>
  "refused" in answer ? answer.refused.code : answer.changed.meshes.get(11)?.positions[0];

const turned = (angle: number): Operation => ({ op: "rotate", ids: [1], centre: [0, 0], angle });

test("an engine drags a rotation, commits it and takes it back", () => {
  const engine = openEngine(instance.exports);
  engine.apply(RECTANGLE);

  const drawn = engine.save();

  // The north-east corner, (4, -3), turns clockwise seen from above.
  expect(east(engine.begin(turned(90)))).toBe(3);
  expect(east(engine.undo())).toBe("drag_running");
  expect(east(engine.preview(turned(180)))).toBe(-4);
  expect(east(engine.preview({ op: "move", ids: [1], offset: [1, 0] }))).toBe("other_operation");
  expect(engine.commit()).toEqual({
    created: [],
    deleted: [],
    changed: { meshes: new Map(), derived: new Map() },
    warnings: [],
  });
  expect(engine.save()).toContain('{"id":3,"x":-4.0,"z":3.0}');

  expect(east(engine.undo())).toBe(4);
  expect(engine.save()).toBe(drawn);
  expect(east(engine.redo())).toBe(-4);
  expect(east(engine.redo())).toBe("nothing_to_redo");

  engine.begin({ op: "move", ids: [2], offset: [1, 0] });

  expect(east(engine.cancel())).toBe(-4);
  expect(east(engine.cancel())).toBe("no_drag");
  expect(east(engine.apply({ op: "move", ids: [11], offset: [1, 0] }))).toBe("wrong_kind");
});

test("a refusal is an answer of its code and ids", () => {
  const engine = openEngine(instance.exports);

  expect(engine.read([3])).toEqual({ refused: { code: "unknown_id", ids: [3] } });
  expect(engine.apply({ ...RECTANGLE, eaveHeight: 0 })).toEqual({
    refused: { code: "invalid_number", ids: [] },
  });
  expect(engine.load('{"version":1,"nextId":1,"scene":{"buildings":[]},"units":"feet"}')).toEqual({
    refused: { code: "unknown_field", ids: [] },
  });
  expect(engine.save()).toBe(EMPTY);
});

test("a mesh outlives the calls after it", () => {
  const engine = openEngine(instance.exports);
  const first = engine.apply(RECTANGLE);

  for (let drawn = 0; drawn < 200; drawn += 1) engine.apply(RECTANGLE);

  // The engine's memory grew and was reused since: the mesh is the host's own copy.
  expect("refused" in first ? [] : [...(first.changed.meshes.get(7)?.positions ?? [])]).toEqual([
    4, 0, -3, 0, 0, -3, 0, 2.5, -3, 4, 2.5, -3,
  ]);
});

test("a call the engine cannot read throws", () => {
  const engine = openEngine(instance.exports);

  // @ts-expect-error: no such operation
  expect(() => engine.apply({ op: "levitate" })).toThrow("unknown variant");
  expect(() => openEngine({})).toThrow(new TypeError("WASM lacks the engine handle"));
});
