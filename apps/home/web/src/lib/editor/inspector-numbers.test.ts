/// <reference types="bun" />
// The inspector's lengths, position and turn (#941, ADR 31 *Lengths*, *Position*, *Rotation*): a
// building's or part's length and width are Resize's, its position the middle where Move's gizmo
// stands, and each typed value is the operation the handle's drag sends, one undo step. Every test
// names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { bench, clickAt, key, made, saved } from "./editor.harness.ts";
import { A } from "./selecting.harness.ts";
import {
  GABLED,
  gabled,
  L_HOUSE,
  lHouse,
  NEIGHBOUR,
  neighbours,
  ON_GABLED,
} from "./shapes.harness.ts";

/** The calls that edit: reads left out. */
const edits = (calls: readonly Call[]): Call[] =>
  calls.filter(({ name }) => name !== "read" && name !== "elements");

test("in Select a part picked shows its length, width and position", () => {
  const { editor } = bench(gabled());

  clickAt(editor, ON_GABLED);

  const { id, length, width, east, south } = editor.view.measured ?? {};

  expect([id, length, width]).toEqual([GABLED.part, 10, 8]);
  expect(east).toBeCloseTo(0, 9);
  expect(south).toBeCloseTo(0, 9);
});

test("in Select a length typed is Resize's drag of the east edge, one undo step", () => {
  const { editor, engine, calls } = bench(gabled());
  const before = saved(engine);

  clickAt(editor, ON_GABLED);
  calls.length = 0;
  editor.enter({ id: GABLED.part, field: "length", value: 12.5 });

  expect(made(edits(calls))).toEqual([
    [{ op: "resize", id: GABLED.building, handle: "edge", edge: GABLED.east, value: 2.5 }],
  ]);
  expect(editor.view.measured).toMatchObject({ length: 12.5, width: 8 });

  editor.act("undo");

  expect(saved(engine)).toBe(before);
  expect(editor.view.measured).toMatchObject({ length: 10 });
});

test("in Resize a width typed is the south edge's drag, and the handles follow", () => {
  const { editor, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "s");
  calls.length = 0;
  editor.enter({ id: GABLED.part, field: "width", value: 7 });

  expect(made(edits(calls))).toEqual([
    [{ op: "resize", id: GABLED.building, handle: "edge", edge: GABLED.south, value: -1 }],
  ]);

  const south = editor.view.handles.find(
    (handle) => handle.handle === "edge" && handle.id === GABLED.south,
  );

  expect(south).toMatchObject({ length: 7 });
});

test("in Move a position typed moves the part by the difference, and the gizmo with it", () => {
  const { editor, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "m");

  const middle = () =>
    editor.view.handles.flatMap((handle) => (handle.handle === "free" ? [handle.at] : []))[0] ?? [
      NaN,
      NaN,
      NaN,
    ];

  const [x, y, z] = middle();

  calls.length = 0;
  editor.enter({ id: GABLED.part, field: "east", value: 3 });
  editor.enter({ id: GABLED.part, field: "south", value: -2 });

  expect(made(edits(calls))).toEqual([
    [{ op: "move", ids: [GABLED.part], offset: [3, 0] }],
    [{ op: "move", ids: [GABLED.part], offset: [0, -2] }],
  ]);
  expect(editor.view.measured?.east).toBeCloseTo(3, 9);
  expect(editor.view.measured?.south).toBeCloseTo(-2, 9);

  // Mesh corners are single floats.
  expect(middle()).toEqual([expect.closeTo(x + 3, 5), y, expect.closeTo(z - 2, 5)]);
});

test("in Select a turn typed is Rotate's about the middle, and the field shows 0 again", () => {
  const { editor, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  calls.length = 0;
  editor.enter({ id: GABLED.part, field: "turn", value: 90 });

  expect(made(edits(calls))).toEqual([
    [
      {
        op: "rotate",
        ids: [GABLED.part],
        centre: [expect.closeTo(0, 9), expect.closeTo(0, 9)],
        angle: 90,
      },
    ],
  ]);
  // A quarter turn: the house runs north–south now.
  expect(editor.view.measured?.length).toBeCloseTo(8, 9);
  expect(editor.view.measured?.width).toBeCloseTo(10, 9);
});

test("in Select a building chosen from the list measures as a whole: the L-house's width is its wing's", () => {
  const { editor } = bench(lHouse());

  editor.act("level.buildings");
  editor.select(L_HOUSE.building);

  expect(editor.view.measured).toMatchObject({ id: L_HOUSE.building, length: 12, width: 12 });

  editor.enter({ id: L_HOUSE.building, field: "width", value: 13 });

  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.measured?.width).toBeCloseTo(13, 9);
});

test("in Select a refused length changes nothing and says why", () => {
  const { editor, engine } = bench(neighbours());
  const before = saved(engine);

  editor.act("level.buildings");
  editor.select(A.part);
  editor.enter({ id: A.part, field: "length", value: 5 });

  expect(editor.view.refused).toEqual({ code: "touching_building", ids: [NEIGHBOUR.building] });
  expect(saved(engine)).toBe(before);
  expect(editor.view.measured).toMatchObject({ length: 4 });
});

test("in Select a roof face and several objects have no lengths or position", () => {
  const { editor } = bench(gabled());

  editor.act("level.modules");
  editor.select(GABLED.faces[0]);

  expect(editor.view.measured).toBeUndefined();
});
