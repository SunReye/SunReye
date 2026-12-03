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
import { groupsOf, QUARTER } from "../../../../../../packages/builder/src/editor/fields.ts";
import { sharedPitch } from "../../../../../../packages/builder/src/editor/facts.ts";
import { documentOf } from "./editor.harness.ts";
import { GABLE } from "./openings.harness.ts";
import {
  GABLED,
  gabled,
  handmade,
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

test("in Select a part's measures carry the pitch its roof faces share, else mixed", () => {
  const { editor } = bench(gabled());

  clickAt(editor, ON_GABLED);

  expect(editor.view.measured?.pitch).toBeCloseTo(36.87, 2);

  const { editor: steep } = bench(
    documentOf(GABLE, { op: "setPitch", face: GABLED.faces[0], pitch: 20 }),
  );

  clickAt(steep, ON_GABLED);

  expect(steep.view.measured?.pitch).toBe("mixed");
});

test("pitches within a twentieth of a degree are one, others are mixed, none is none", () => {
  expect(sharedPitch([35, 35.04])).toBeCloseTo(35, 1);
  expect(sharedPitch([35, 36])).toBe("mixed");
  expect(sharedPitch([])).toBeUndefined();
});

/** Where point `id` of the gabled house stands, east and south of the origin. */
function pointOf(
  engine: ReturnType<typeof bench>["engine"],
  id: number,
): readonly [number, number] {
  const reading = engine.read([GABLED.building]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  if (value?.kind !== "point") throw new TypeError("no point");

  return [value.x, value.z];
}

test("in Select the quarter turns are clockwise seen from above, east towards south", () => {
  const { editor, engine } = bench(gabled());
  const [x, z] = pointOf(engine, GABLED.points[0]);

  clickAt(editor, ON_GABLED);
  editor.enter({ id: GABLED.part, field: "turn", value: QUARTER.right });

  const [right, down] = pointOf(engine, GABLED.points[0]);

  // A point at (x, z) about the middle (0, 0) goes to (-z, x).
  expect([right, down].map((value) => Math.round(value * 1e6) / 1e6)).toEqual([-z, x]);

  editor.enter({ id: GABLED.part, field: "turn", value: QUARTER.left });

  expect(pointOf(engine, GABLED.points[0]).map((value) => Math.round(value * 1e6) / 1e6)).toEqual([
    x,
    z,
  ]);
});

test("in Select a part's page has the size with its pitch, and the place with a turn to make", () => {
  const { editor } = bench(gabled());

  clickAt(editor, ON_GABLED);

  const [one] = editor.view.inspected;
  const [size, place] = one === undefined ? [] : groupsOf(one, editor.view.measured);

  expect(size?.rows.map(({ label }) => label)).toEqual([
    "Länge",
    "Breite",
    "Traufhöhe",
    "Firsthöhe",
    "Dachneigung",
  ]);
  expect(size?.rows.at(-1)).toMatchObject({ unit: "°" });
  expect(size?.rows.at(-1)?.value).toBeCloseTo(36.87, 2);
  // The turn is two buttons and a field, not a row of numbers.
  expect(place?.rows.map(({ label }) => label)).toEqual(["Ost", "Süd"]);
  expect(place).toMatchObject({ turn: true });
});

test("in Select roof faces of different pitches show the pitch as mixed", () => {
  const { editor } = bench(documentOf(GABLE, { op: "setPitch", face: GABLED.faces[0], pitch: 20 }));

  clickAt(editor, ON_GABLED);

  const [one] = editor.view.inspected;
  const [size] = one === undefined ? [] : groupsOf(one, editor.view.measured);

  expect(size?.rows.at(-1)).toMatchObject({ label: "Dachneigung", text: "gemischt" });
});

test("a generated roof's Dachneigung is typed, and is Resize's roofPitch of its building", () => {
  const { editor, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);

  const [one] = editor.view.inspected;
  const [size] = one === undefined ? [] : groupsOf(one, editor.view.measured);

  expect(size?.rows.at(-1)).toMatchObject({ label: "Dachneigung", field: "roofPitch" });

  calls.length = 0;
  editor.enter({ id: GABLED.part, field: "roofPitch", value: 30 });

  expect(made(edits(calls))).toEqual([
    [{ op: "resize", id: GABLED.building, handle: "roofPitch", value: 30 }],
  ]);
  expect(editor.view.refused).toBeUndefined();
});

test("a roof shaped by hand, or of faces that differ, shows its Dachneigung but takes none", () => {
  for (const stored of [handmade(), documentOf(GABLE, { op: "setPitch", face: 11, pitch: 20 })]) {
    const { editor } = bench(stored);

    clickAt(editor, ON_GABLED);

    const [one] = editor.view.inspected;
    const [size] = one === undefined ? [] : groupsOf(one, editor.view.measured);

    expect(size?.rows.at(-1)).toMatchObject({ label: "Dachneigung" });
    expect(size?.rows.at(-1)?.field).toBeUndefined();
  }
});
