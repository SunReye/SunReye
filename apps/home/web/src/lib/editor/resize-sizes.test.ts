/// <reference types="bun" />
// Resize's corner, pitch and eave-height handles (#908, #925), and the wall pulled into a
// neighbour: each drag one engine transaction with its size in the value box. Every test names
// its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, named, pointer, saved } from "./editor.harness.ts";
import {
  dragged,
  dragHandle,
  edits,
  faceOf,
  handleOn,
  heightsOf,
  lengthOf,
  micro,
  placeOf,
} from "./resize.harness.ts";
import { ON_A } from "./selecting.harness.ts";
import { gabled, GABLED, NEIGHBOUR, neighbours, ON_GABLED } from "./shapes.harness.ts";
import { fieldsOf } from "./transform.harness.ts";

test("in Resize a drag on the eave-height handle lifts the eaves, one transaction, its height in the value box", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);

  expect(key(editor, "s")).toBe(true);
  expect(editor.view.mode).toBe("resize");
  // It stands in the middle of the part, on its eaves.
  expect(handleOn(editor, "eaveHeight", GABLED.part).at).toEqual([0, 3, 0]);

  const before = saved(engine);

  calls.length = 0;

  const last = dragHandle(editor, "eaveHeight", GABLED.part, [
    [0, 0.5, 0],
    [0, 1, 0],
  ]);

  const resize = { op: "resize", id: GABLED.building, handle: "eaveHeight", part: GABLED.part };

  expect(named(edits(calls))).toEqual(["begin", "preview", "preview"]);
  expect(dragged(calls)[0]).toEqual({ ...resize, value: 3 });
  expect(dragged(calls)[2]).toMatchObject(resize);
  expect(fieldsOf(editor)).toEqual([["height", 4]]);
  // The handle follows the eaves as the engine answers them.
  expect(handleOn(editor, "eaveHeight", GABLED.part).at[1]).toBeCloseTo(4, 9);

  calls.length = 0;
  pointer(editor, "up", last);

  expect(named(edits(calls))).toEqual(["commit"]);
  // Its faces keep their pitch: the ridge goes as far.
  expect(heightsOf(engine, GABLED.part)).toEqual([4, 7]);
  expect(handleOn(editor, "eaveHeight", GABLED.part).at[1]).toBeCloseTo(4, 9);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Resize a corner handle pulls both its walls, the house's length and width in the value box", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "s");
  calls.length = 0;

  // The south-east corner, 1 m east and 2 m south.
  const last = dragHandle(editor, "corner", 5, [[1, 0, 2]]);
  const [, preview] = dragged(calls);

  expect(preview).toMatchObject({ op: "resize", id: GABLED.building, handle: "corner", corner: 5 });
  expect(fieldsOf(editor)).toEqual([
    ["length", 11],
    ["width", 10],
  ]);

  pointer(editor, "up", last);

  expect(lengthOf(engine, GABLED.south)).toBe(11);
  expect(lengthOf(engine, GABLED.east)).toBe(10);

  // Typed after the drag, both sizes take its step's place: the corner goes 2 m east, 1 m south.
  calls.length = 0;
  editor.type([12, 9]);

  expect(named(edits(calls))).toEqual(["undo", "apply"]);
  expect(placeOf(engine, 5)).toEqual([7, 5]);
});

test("in Resize a pitch handle sets its face's pitch and keeps the base edge", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "s");
  calls.length = 0;

  // The south face's handle stands 1.6875 m over its low edge, at 36.87°: half a metre up, the
  // face rises 0.75 × 2.1875 / 1.6875 per metre.
  const last = dragHandle(editor, "pitch", 11, [[0, 0.5, 0]]);

  expect(dragged(calls)[0]).toEqual({
    op: "resize",
    id: GABLED.building,
    handle: "pitch",
    face: 11,
    value: 36.86989764584402,
  });
  expect(fieldsOf(editor)?.map(([name, value]) => [name, Math.round(value * 100) / 100])).toEqual([
    ["pitch", 44.19],
  ]);

  pointer(editor, "up", last);
  editor.type([45]);

  expect(faceOf(engine, 11)).toEqual([45, GABLED.south]);
  // The south wall stays; the ridge goes to where 45° from the south meets 36.87° from the north.
  expect(placeOf(engine, 5)).toEqual([5, 4]);
  expect(heightsOf(engine, GABLED.part)[1]).toBe(micro(3 + 4 - 4 / 7));
});

test("in Resize a wall pulled into the neighbour is refused with the neighbour red", () => {
  const { editor, engine } = bench(neighbours());

  clickAt(editor, ON_A);
  key(editor, "s");

  // House A's east wall, edge 8: 0.2 m east it stays clear of the neighbour 0.4 m away, 1 m not.
  const last = dragHandle(editor, "edge", 8, [
    [0.2, 0, 0],
    [1, 0, 0],
  ]);

  expect(editor.view.refused).toEqual({ code: "touching_building", ids: [NEIGHBOUR.building] });
  expect(editor.view.red).toEqual(NEIGHBOUR.meshes);
  expect(fieldsOf(editor)).toEqual([["length", 4.2]]);

  pointer(editor, "up", last);

  expect(editor.view.refused?.code).toBe("touching_building");
  expect(editor.view.red).toEqual(NEIGHBOUR.meshes);
  expect(lengthOf(engine, 7)).toBe(4.2);
});
