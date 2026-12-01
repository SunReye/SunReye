// The geometry engine through its typed wrapper (ADRs 30, 31): load, one operation, one drag, save. The
// engine's own cases are the crate's tests; these prove the path through the WASM artifact.

import { expect, test } from "bun:test";
import type { Derived, Element, ElementKind, Engine, Id, Operation, Refused } from "./index.d.ts";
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
  // A flat roof reaches 0.3 m past its walls.
  positions: new Float32Array([4.3, 2.5, -3.3, -0.3, 2.5, -3.3, -0.3, 2.5, 0.3, 4.3, 2.5, 0.3]),
  indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
};

/** An answer that changed nothing; 0 in an answer is the grid object (#983). */
const NOTHING = {
  created: [],
  deleted: [],
  changed: { meshes: new Map(), derived: new Map() },
  warnings: [],
  lines: [],
};

/** The engine's scene as a document. */
const saved = (engine: Readonly<Engine>): string => {
  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
};

/** A derived face's area. */
const area = (face: Derived | undefined): number =>
  face?.kind === "face" ? face.area : Number.NaN;

test("an engine loads a document, draws a rectangle and saves", () => {
  const engine = openEngine(instance.exports);

  expect(engine.load(EMPTY)).toEqual(NOTHING);

  const answer = engine.apply(RECTANGLE);

  if ("refused" in answer) throw new Error(answer.refused.code);

  expect(answer.created).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(answer.deleted).toEqual([]);
  expect(answer.warnings).toEqual([]);
  expect([...answer.changed.meshes.keys()]).toEqual([0, 7, 8, 9, 10, 11]);
  expect(answer.changed.meshes.get(11)).toEqual(ROOF);
  expect(answer.changed.derived.get(2)).toEqual({
    kind: "part",
    eaveHeight: 2.5,
    ridgeHeight: 2.5,
  });
  expect(answer.changed.derived.get(11)).toMatchObject({ kind: "face", pitch: 0 });
  expect(area(answer.changed.derived.get(11))).toBeCloseTo(4.6 * 3.6, 9);
  expect(answer.changed.derived.get(8)).toEqual({ kind: "edge", from: 4, to: 5, length: 3 });
  expect(answer.changed.derived.get(4)).toEqual({ kind: "point", x: 0, z: -3 });

  const document = saved(engine);

  expect(document).toStartWith('{"version":1,"nextId":12,"scene":{"buildings":[{"id":1,');

  const again = openEngine(instance.exports);

  expect(again.load(document)).toMatchObject({ created: answer.created, deleted: [] });
  expect(saved(again)).toBe(document);

  const read = again.read([11]);

  if ("refused" in read) throw new Error(read.refused.code);

  // The smallest rectangle around its wall line, as a ready roof is placed.
  expect(again.rectangle([2])).toEqual({ corner: [0, -3], width: 4, depth: 3, turn: 0 });
  expect(read.meshes).toEqual(new Map([[11, ROOF]]));
  expect(area(read.derived.get(11))).toBeCloseTo(4.6 * 3.6, 9);
});

/** As much of an answer as these tests read. */
interface Drawn {
  readonly changed: {
    readonly meshes: {
      readonly get: (id: number) => { readonly positions: ArrayLike<number> } | undefined;
    };
  };
}

/** The north wall's first corner's x in an answer, or the code it was refused with. */
const east = (answer: Drawn | Refused) =>
  "refused" in answer ? answer.refused.code : answer.changed.meshes.get(7)?.positions[0];

const turned = (angle: number): Operation => ({ op: "rotate", ids: [1], centre: [0, 0], angle });

test("an engine drags a rotation, commits it and takes it back", () => {
  const engine = openEngine(instance.exports);
  engine.apply(RECTANGLE);

  const drawn = saved(engine);

  // The north-east corner, (4, -3), turns clockwise seen from above.
  expect(east(engine.begin(turned(90)))).toBe(3);
  expect(east(engine.undo())).toBe("drag_running");
  expect(engine.save()).toEqual({ refused: { code: "drag_running", ids: [] } });
  expect(east(engine.preview(turned(180)))).toBe(-4);
  expect(east(engine.preview({ op: "move", ids: [1], offset: [1, 0] }))).toBe("other_operation");
  expect(engine.commit()).toEqual(NOTHING);
  expect(saved(engine)).toContain('{"id":3,"x":-4.0,"z":3.0}');

  expect(east(engine.undo())).toBe(4);
  expect(saved(engine)).toBe(drawn);
  expect(east(engine.redo())).toBe(-4);
  expect(east(engine.redo())).toBe("nothing_to_redo");

  engine.begin({ op: "move", ids: [2], offset: [1, 0] });

  expect(east(engine.cancel())).toBe(-4);
  expect(east(engine.cancel())).toBe("no_drag");
  expect(east(engine.apply({ op: "move", ids: [11], offset: [1, 0] }))).toBe("wrong_kind");
});

test("a template is placed, copied beside itself, raised and refused back onto its original", () => {
  const engine = openEngine(instance.exports);

  const applied = (operation: Operation) => {
    const answer = engine.apply(operation);

    if ("refused" in answer) throw new Error(answer.refused.code);

    return answer;
  };

  // A Satteldach over 10 m by 8 m: building 1 with ids to 12, and its seven openings to 19.
  applied({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const copy = applied({ op: "duplicate", ids: [1] });

  // The copy, its openings with it.
  expect(copy.created).toEqual(Array.from({ length: 19 }, (_, at) => 20 + at));

  // The copy's part, 21: its eaves from 3 m to 4 m.
  const raised = applied({ op: "resize", id: 20, handle: "eaveHeight", part: 21, value: 4 });
  const part = raised.changed.derived.get(21);

  expect(part?.kind === "part" && part.eaveHeight).toBe(4);
  // The copy stands 1 m east of its original.
  expect(engine.apply({ op: "move", ids: [20], offset: [-3, 0] })).toEqual({
    refused: { code: "touching_building", ids: [1] },
  });
});

// Straight down onto the rectangle's flat roof.
const ROOF_RAY = { origin: [2, 10, -1.5], direction: [0, -1, 0] } as const;

test("an engine answers what a ray strikes and what lies near a place", () => {
  const engine = openEngine(instance.exports);
  engine.apply(RECTANGLE);

  // The south wall, z = 0, from the south-west corner east.
  const wall = { origin: [1, 1, 10], direction: [0, 0, -1] } as const;

  expect(engine.pick(wall)).toEqual({
    id: 9,
    kind: "wall",
    building: 1,
    part: 2,
    at: [1, 1, 0],
    wallSpot: { part: 2, wall: 9, along: 1, height: 1 },
  });
  expect(engine.pick(ROOF_RAY)).toEqual({
    id: 11,
    kind: "face",
    building: 1,
    part: 2,
    at: [2, 2.5, -1.5],
  });
  expect(engine.pick({ origin: [2, 10, -1.5], direction: [0, 1, 0] })).toBeNull();
  expect(engine.nearby({ place: [0.5, -0.2], level: "ground", radius: 0.6 })).toEqual({
    points: [{ id: 5, x: 0, z: 0 }],
    edges: [
      {
        id: 9,
        ends: [
          [0, 0],
          [4, 0],
        ],
      },
      {
        id: 8,
        ends: [
          [0, -3],
          [0, 0],
        ],
      },
    ],
  });
});

test("during a drag pick and nearby leave the drag's building out; other reads stay refused", () => {
  const engine = openEngine(instance.exports);
  engine.apply(RECTANGLE);
  engine.begin({ op: "move", ids: [1], offset: [0, 0] });

  expect(engine.pick(ROOF_RAY)).toBeNull();
  expect(engine.nearby({ place: [0.5, -0.2], radius: 0.6 })).toEqual({ points: [], edges: [] });
  expect(engine.read([1])).toEqual({ refused: { code: "drag_running", ids: [] } });
  expect(engine.rectangle([1])).toEqual({ refused: { code: "drag_running", ids: [] } });
  expect(engine.save()).toEqual({ refused: { code: "drag_running", ids: [] } });
  expect(engine.nearby({ place: [0, 0], radius: -1 })).toEqual({
    refused: { code: "invalid_number", ids: [] },
  });
});

/** Element `id` of the rectangle's part. */
const of = (id: Id, kind: ElementKind, more: Partial<Element> = {}): Element => ({
  id,
  kind,
  building: 1,
  part: 2,
  ...more,
});

test("an engine lists its elements, their owners and each part's standing, during a drag too", () => {
  const engine = openEngine(instance.exports);
  engine.apply(RECTANGLE);

  const listed = engine.elements();

  expect(listed).toEqual([
    { id: 0, kind: "grid", building: 0 },
    { id: 1, kind: "building", building: 1 },
    { id: 2, kind: "part", building: 1, standing: "ground" },
    ...[3, 4, 5, 6].map((id) => of(id, "point")),
    ...[7, 8, 9, 10].map((id) => of(id, "edge")),
    of(11, "face"),
  ]);

  engine.begin({ op: "move", ids: [1], offset: [0, 0] });

  expect(engine.elements()).toEqual(listed);
});

test("a refusal is an answer of its code and ids", () => {
  const engine = openEngine(instance.exports);

  expect(engine.read([3])).toEqual({ refused: { code: "unknown_id", ids: [3] } });
  expect(engine.rectangle([3])).toEqual({ refused: { code: "unknown_id", ids: [3] } });
  expect(engine.apply({ ...RECTANGLE, eaveHeight: 0 })).toEqual({
    refused: { code: "invalid_number", ids: [] },
  });
  expect(engine.load('{"version":1,"nextId":1,"scene":{"buildings":[]},"units":"feet"}')).toEqual({
    refused: { code: "unknown_field", ids: [] },
  });
  expect(saved(engine)).toBe(EMPTY);
});

test("a mesh outlives the calls after it", () => {
  const engine = openEngine(instance.exports);
  const first = engine.apply(RECTANGLE);

  // Each a building of its own, 10 m east of the one before: a new building touches none.
  for (let drawn = 1; drawn <= 200; drawn += 1) {
    const next = engine.apply({
      ...RECTANGLE,
      corners: [
        [10 * drawn + 4, -3],
        [10 * drawn, 0],
      ],
    });

    if ("refused" in next) throw new Error(next.refused.code);
  }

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
