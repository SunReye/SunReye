/// <reference types="bun" />
// Moving and sizing an opening by its handles (#945, ADR 35 *Openings*): in Move one handle on
// it slides it along its wall, a window up and down too; in Resize one sizes its width and one
// its height. The engine keeps it on its wall, and each drag is one undo step. Every test names
// its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { HOUSE, movesOf, ON_PANE, windowed } from "./openings.harness.ts";
import { dragHandle, handleOn, micro, sizesOf, standing } from "./resize.harness.ts";
import { fieldsOf } from "./transform.harness.ts";

/** A front door on the south wall from x = 2 to x = 3: opening 14. */
const DOOR = {
  op: "add",
  object: { kind: "opening", opening: "frontDoor" },
  place: { part: 2, edge: 8, offset: 7 },
} as const;

/** The offset, width, height and sill the engine reads of opening `id`, to the micrometre. */
function readOf(engine: ReturnType<typeof bench>["engine"], id: number): number[] {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "opening"
    ? [value.offset, value.width, value.height, value.sill].map((size) => micro(size))
    : [];
}

test("in Move a window's handle slides it along its wall and up it, one undo step", () => {
  const { editor, engine, calls } = bench(windowed());
  const before = saved(engine);

  clickAt(editor, ON_PANE);
  key(editor, "m");

  expect(standing(editor)).toEqual([["slide", HOUSE.first]]);

  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "slide", HOUSE.first, [[1.5, 0.3, 0]]));

  // The south wall runs east: 1.5 m along it and 0.3 m up.
  expect(movesOf(calls)).toEqual([
    [0, 0, 0],
    [1.5, 0, 0.3],
  ]);
  expect(readOf(engine, HOUSE.first)).toEqual([5.9, 1.2, 1.4, 1.2]);
  expect(fieldsOf(editor)).toEqual([
    ["distance", 1.5],
    ["rise", 0.3],
  ]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move a door's handle slides it along its wall only", () => {
  const { editor, engine, calls } = bench(windowed(DOOR));

  editor.act("level.buildings");
  editor.select(14);
  key(editor, "m");
  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "slide", 14, [[-0.5, 0.4, 0]]));

  // No way up is asked for: a door stays on the ground.
  expect(movesOf(calls).at(-1)).toEqual([-0.5, 0, undefined]);
  expect(readOf(engine, 14)).toEqual([6.5, 1, 2.1, 0]);
  expect(fieldsOf(editor)).toEqual([["distance", -0.5]]);
});

test("in Move a window dragged past its wall's end stops there, and its handle with it", () => {
  const { editor, engine } = bench(windowed());

  clickAt(editor, ON_PANE);
  key(editor, "m");

  const last = dragHandle(editor, "slide", HOUSE.first, [[6, 0, 0]]);

  // The wall ends at x = 5: the window's middle stands 0.6 m before it, 1.6 m up.
  expect(handleOn(editor, "slide", HOUSE.first).at.map((at) => micro(at))).toEqual([4.4, 1.6, 4]);

  pointer(editor, "up", last);

  expect(readOf(engine, HOUSE.first)).toEqual([8.8, 1.2, 1.4, 0.9]);
});

test("in Move a window dragged onto another opening keeps its last valid place", () => {
  const { editor, engine } = bench(windowed(DOOR));

  clickAt(editor, ON_PANE);
  key(editor, "m");

  // A metre on it is free; two metres on it would share wall with the door.
  const last = dragHandle(editor, "slide", HOUSE.first, [
    [1, 0, 0],
    [2, 0, 0],
  ]);

  expect(editor.view.refused).toEqual({ code: "overlapping_opening", ids: [HOUSE.first, 14] });

  pointer(editor, "up", last);

  expect(readOf(engine, HOUSE.first)).toEqual([5.4, 1.2, 1.4, 0.9]);
});

test("in Resize a window's handles size its width and its height, each drag one undo step", () => {
  const { editor, engine, calls } = bench(windowed());

  clickAt(editor, ON_PANE);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["width", HOUSE.first],
    ["height", HOUSE.first],
  ]);

  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "width", HOUSE.first, [[0.5, 0, 0]]));

  expect(sizesOf(calls)).toEqual([1.2, 1.7]);
  expect(fieldsOf(editor)).toEqual([["width", 1.7]]);

  pointer(editor, "up", dragHandle(editor, "height", HOUSE.first, [[0, 0.3, 0]]));

  expect(readOf(engine, HOUSE.first)).toEqual([4.4, 1.7, 1.7, 0.9]);
  expect(fieldsOf(editor)).toEqual([["tall", 1.7]]);

  // A typed height takes the drag's place: one step for both.
  editor.type([1]);
  expect(readOf(engine, HOUSE.first)).toEqual([4.4, 1.7, 1, 0.9]);

  key(editor, "z", { ctrl: true });
  expect(readOf(engine, HOUSE.first)).toEqual([4.4, 1.7, 1.4, 0.9]);
});

test("in Resize a height dragged above the eave stops under it", () => {
  const { editor, engine } = bench(windowed());

  clickAt(editor, ON_PANE);
  key(editor, "s");
  pointer(editor, "up", dragHandle(editor, "height", HOUSE.first, [[0, 2, 0]]));

  // From its sill at 0.9 m to the wall's top at 3 m.
  expect(readOf(engine, HOUSE.first)).toEqual([4.4, 1.2, 2.1, 0.9]);
});

test("in Rotate an opening has no handle", () => {
  const { editor } = bench(windowed());

  clickAt(editor, ON_PANE);
  key(editor, "r");

  expect(editor.view.handles).toEqual([]);
});
