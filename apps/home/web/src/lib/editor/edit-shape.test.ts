/// <reference types="bun" />
// Edit shape (#908, #925): E shows the selected object's points and edges as handles; a point's
// drag moves it, an edge's its two points, each one engine transaction; a face that would
// collapse or cross itself is refused with its ids red; and an edit of the shape drops the
// building's recipe. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, named, pointer, saved } from "./editor.harness.ts";
import {
  dragged,
  dragHandle,
  edits,
  handleOn,
  micro,
  placeOf,
  standing,
} from "./resize.harness.ts";
import { gabled, GABLED, ON_GABLED } from "./shapes.harness.ts";
import { fieldsOf } from "./transform.harness.ts";

test("in Edit shape the selected part's points and edges are handles, on its eaves", () => {
  const { editor, calls } = bench(gabled());

  calls.length = 0;

  // Chosen with nothing selected it asks for an object and calls no engine.
  expect(key(editor, "e")).toBe(true);
  expect(editor.view.mode).toBe("editShape");
  expect(editor.view.asks).toBe("object");
  expect(editor.view.handles).toEqual([]);
  expect(named(calls)).toEqual([]);

  clickAt(editor, ON_GABLED);

  expect(editor.view.asks).toBeUndefined();
  expect(standing(editor)).toEqual([
    ["line", GABLED.west],
    ["line", GABLED.south],
    ["line", GABLED.east],
    ["line", GABLED.north],
    ["point", 3],
    ["point", 4],
    ["point", 5],
    ["point", 6],
  ]);
  expect(handleOn(editor, "point", 5).at).toEqual([5, 3, 4]);
  expect(handleOn(editor, "line", GABLED.east)).toMatchObject({
    ends: [5, 6],
    from: [5, 3, 4],
    to: [5, 3, -4],
  });
});

test("in Edit shape a drag on a point moves it, one transaction, and drops the building's recipe", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "e");

  expect(saved(engine).includes('"recipe"')).toBe(true);

  calls.length = 0;

  // The south-east corner, 1 m east and 1 m south.
  const last = dragHandle(editor, "point", 5, [[1, 0, 1]]);

  expect(named(edits(calls))).toEqual(["begin", "preview"]);
  expect(dragged(calls)[0]).toEqual({ op: "movePoint", point: 5, to: [5, 4] });
  expect(dragged(calls)[1]).toMatchObject({ op: "movePoint", point: 5 });
  // How far and which way it went: south-east.
  expect(fieldsOf(editor)).toEqual([
    ["distance", micro(Math.SQRT2)],
    ["direction", 135],
  ]);
  // The handle follows the point as the engine answers it.
  expect(handleOn(editor, "point", 5).at.map(micro)).toEqual([6, 3, 5]);

  calls.length = 0;
  pointer(editor, "up", last);

  expect(named(edits(calls))).toEqual(["commit"]);
  expect(placeOf(engine, 5)).toEqual([6, 5]);
  // Its hand edit is never undone by a regeneration.
  expect(saved(engine).includes('"recipe"')).toBe(false);

  key(editor, "z", { ctrl: true });

  expect(placeOf(engine, 5)).toEqual([5, 4]);
  expect(saved(engine).includes('"recipe"')).toBe(true);
});

test("in Edit shape a drag on an edge moves its two points together", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "e");
  calls.length = 0;

  // The east wall, 1 m east.
  const last = dragHandle(editor, "line", GABLED.east, [[1, 0, 0]]);

  expect(named(edits(calls))).toEqual(["begin", "preview"]);
  expect(dragged(calls)[0]).toEqual({ op: "move", ids: [5, 6], offset: [0, 0] });

  pointer(editor, "up", last);

  expect([placeOf(engine, 5), placeOf(engine, 6)]).toEqual([
    [6, 4],
    [6, -4],
  ]);
  // The other wall's points stay.
  expect(placeOf(engine, 4)).toEqual([-5, 4]);
});

test("in Edit shape a point dragged until a face would cross itself is refused, the faces red", () => {
  const { editor, engine } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "e");

  // 1 m west the roof still stands; 12 m west the south-east corner lies past the south-west one.
  const last = dragHandle(editor, "point", 5, [
    [-1, 0, 0],
    [-12, 0, 0],
  ]);

  expect(editor.view.refused).toEqual({ code: "crossing_face", ids: GABLED.faces });
  expect(editor.view.red).toEqual(GABLED.faces);
  // The last valid handles stay.
  expect(handleOn(editor, "point", 5).at.map(micro)).toEqual([4, 3, 4]);
  expect(fieldsOf(editor)).toEqual([
    ["distance", 1],
    ["direction", -90],
  ]);

  pointer(editor, "up", last);

  expect(editor.view.refused?.code).toBe("crossing_face");
  expect(editor.view.red).toEqual(GABLED.faces);
  expect(placeOf(engine, 5)).toEqual([4, 4]);
});

test("in Edit shape an edge dragged past the wall across is refused, the collapsing faces red", () => {
  const { editor, engine } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "e");
  // The east wall, 11 m west: 1 m past the west wall.
  dragHandle(editor, "line", GABLED.east, [[-11, 0, 0]]);

  expect(editor.view.refused).toEqual({ code: "collapsing_face", ids: GABLED.faces });
  expect(editor.view.red).toEqual(GABLED.faces);
  // Nothing went: the drag shows the house as it was.
  expect(handleOn(editor, "line", GABLED.east).from).toEqual([5, 3, 4]);

  key(editor, "Escape");

  expect(editor.view.red).toEqual([]);
  expect(placeOf(engine, 5)).toEqual([5, 4]);
});
