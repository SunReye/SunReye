/// <reference types="bun" />
// Resize (#908, #925): S shows the selected building's edge, corner, pitch and eave-height
// handles; an edge's drag is one engine transaction with the house's size in the value box, a
// typed size one undo step, and a house is made again from its recipe or stretched. The other
// handles are `resize-sizes.test.ts`. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, named, pointer, saved, type Bench } from "./editor.harness.ts";
import {
  dragged,
  dragHandle,
  edits,
  faceOf,
  handleOn,
  lengthOf,
  micro,
  sizesOf,
  standing,
} from "./resize.harness.ts";
import { A, B, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";
import {
  gabled,
  GABLED,
  handmade,
  L_HOUSE,
  lHouse,
  ON_GABLED,
  ON_L_HOUSE,
} from "./shapes.harness.ts";
import { fieldsOf } from "./transform.harness.ts";

/** The pitches of the gabled house's two faces, to three places. */
const pitches = (engine: Bench["engine"]): number[] =>
  GABLED.faces.map((face) => Math.round((faceOf(engine, face)[0] ?? NaN) * 1e3) / 1e3);

test("in Resize the selected house shows its edges', corners', pitches' and eave height's handles", () => {
  const { editor, calls } = bench(gabled());

  calls.length = 0;

  // Chosen with nothing selected it asks for an object and calls no engine.
  expect(key(editor, "s")).toBe(true);
  expect(editor.view.asks).toBe("object");
  expect(editor.view.handles).toEqual([]);
  expect(named(calls)).toEqual([]);

  clickAt(editor, ON_GABLED);

  expect(editor.view.asks).toBeUndefined();
  expect(standing(editor)).toEqual([
    ["edge", GABLED.west],
    ["edge", GABLED.south],
    ["edge", GABLED.east],
    ["edge", GABLED.north],
    ["corner", 4],
    ["corner", 5],
    ["corner", 6],
    ["corner", 3],
    ["pitch", 11],
    ["pitch", 12],
    ["eaveHeight", GABLED.part],
  ]);
  // An edge's in its middle and a corner's on it, both on the eaves; a pitch's on its face, which
  // rises 0.75 per metre from 3 m over the south wall at z = 4.
  expect(handleOn(editor, "edge", GABLED.east).at).toEqual([5, 3, 0]);
  expect(handleOn(editor, "corner", 5).at).toEqual([5, 3, 4]);

  const [x, y, z] = handleOn(editor, "pitch", 11).at;

  expect([x, micro(y - (3 + (4 - z) * 0.75))]).toEqual([0, 0]);
  expect(z).toBeGreaterThan(0);
  expect(z).toBeLessThan(4.5);
});

test("in Resize several objects selected show no handles and ask for one", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  // Chosen with several selected, Resize is greyed (#966): the second is added in it.
  key(editor, "s");
  clickAt(editor, ON_B, { held: { shift: true } });

  expect(editor.view.mode).toBe("resize");
  expect(editor.view.selection).toEqual([A.part, B.part]);
  expect(editor.view.handles).toEqual([]);
  expect(editor.view.asks).toBe("object");
});

test("in Resize a drag on an edge handle pulls the wall out, the house's length in the value box", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "s");

  const before = saved(engine);

  calls.length = 0;

  // The east wall, 1 m and then 2 m further east.
  const last = dragHandle(editor, "edge", GABLED.east, [
    [1, 0, 0],
    [2, 0, 0],
  ]);

  const resize = { op: "resize", id: GABLED.building, handle: "edge", edge: GABLED.east };

  expect(named(edits(calls))).toEqual(["begin", "preview", "preview"]);
  expect(dragged(calls)[0]).toEqual({ ...resize, value: 0 });
  expect(sizesOf(calls)).toEqual([0, 1, 2]);
  // 10 m long before: 12 m now.
  expect(fieldsOf(editor)).toEqual([["length", 12]]);
  // The handle follows the wall as the engine answers it.
  expect(handleOn(editor, "edge", GABLED.east).at.map(micro)).toEqual([7, 3, 0]);

  pointer(editor, "up", last);

  expect(lengthOf(engine, GABLED.south)).toBe(12);
  expect(editor.view.unsaved).toBe(true);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Resize a house still from its recipe is made again from it, one without is stretched", () => {
  for (const [document, kept, pitched] of [
    // Made again 10 m deep under its ridge at 6 m: both faces fall to atan(3 / 5).
    [gabled(), true, [30.964, 30.964]],
    // Stretched, its faces keep their pitch.
    [handmade(), false, [36.87, 36.87]],
  ] as const) {
    const { editor, engine } = bench(document);

    clickAt(editor, ON_GABLED);
    key(editor, "s");
    // The south wall, 2 m further south.
    pointer(editor, "up", dragHandle(editor, "edge", GABLED.south, [[0, 0, 2]]));

    expect(fieldsOf(editor)).toEqual([["width", 10]]);
    expect(lengthOf(engine, GABLED.east)).toBe(10);
    expect(pitches(engine)).toEqual([...pitched]);
    expect(saved(engine).includes('"recipe"')).toBe(kept);
  }
});

test("in Resize a length typed into the value box gives the wall its measured length, one undo step", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "s");

  const before = saved(engine);

  // A press on the handle that never moves opens the box at the length read.
  pointer(editor, "up", dragHandle(editor, "edge", GABLED.east));

  expect(fieldsOf(editor)).toEqual([["length", 10]]);
  expect(saved(engine)).toBe(before);

  calls.length = 0;
  editor.type([12.5]);

  expect(calls.filter(({ name }) => name === "apply").map(({ args }) => args[0])).toEqual([
    { op: "resize", id: GABLED.building, handle: "edge", edge: GABLED.east, value: 2.5 },
  ]);
  expect(lengthOf(engine, GABLED.south)).toBe(12.5);
  expect(fieldsOf(editor)).toEqual([["length", 12.5]]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Resize a press on an edge that is no handle of the L-house's size says why and drags nothing", () => {
  const { editor, calls } = bench(lHouse());

  clickAt(editor, ON_L_HOUSE);

  expect(editor.view.selection).toEqual([L_HOUSE.part]);

  key(editor, "s");
  calls.length = 0;

  const last = dragHandle(editor, "edge", L_HOUSE.step, [[0, 0, 1]]);

  expect(named(edits(calls))).toEqual(["begin"]);
  expect(editor.view.refused).toEqual({ code: "wrong_kind", ids: [L_HOUSE.step] });
  expect(editor.view.values).toBeUndefined();

  pointer(editor, "up", last);

  expect(named(edits(calls))).toEqual(["begin"]);
});
