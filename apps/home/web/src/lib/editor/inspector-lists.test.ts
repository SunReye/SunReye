/// <reference types="bun" />
// The inspector's lists (#941, ADR 31 *Lists*): each level lists the scene's objects of its kinds
// from the engine's `elements`, and a row clicked selects its object as a click in the canvas
// would. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf, key, named, pointer } from "./editor.harness.ts";
import { GRID_ROW } from "./openings.harness.ts";
import { dragArrow } from "./transform.harness.ts";
import { A, B, ON_A, twoHouses } from "./selecting.harness.ts";
import { dormered, DORMERS, GABLED } from "./shapes.harness.ts";
import { rowWords } from "../../../../../../packages/builder/src/editor/row-words.ts";

test("in Select the editor opens on the Buildings list, a level without kinds lists nothing, the Equipment level only the grid object", () => {
  const { editor } = bench(twoHouses());

  expect(editor.view.level).toBe("buildings");
  expect(editor.view.listed.length).toBeGreaterThan(0);

  for (const level of ["surroundings", "strings"] as const) {
    editor.act(`level.${level}`);

    expect(editor.view.listed).toEqual([]);
  }

  editor.act("level.equipment");

  expect(editor.view.listed).toEqual([GRID_ROW]);
});

test("in Select the Buildings level lists each building with its parts under it, a dormer named so", () => {
  const { editor } = bench(dormered());

  editor.act("level.buildings");

  expect(editor.view.listed).toEqual([
    {
      id: GABLED.building,
      kind: "building",
      name: "building",
      number: 1,
      depth: 0,
      pickable: true,
    },
    { id: GABLED.part, kind: "part", name: "part", number: 1, depth: 1, pickable: true },
    { id: DORMERS.west.part, kind: "part", name: "dormer", number: 1, depth: 1, pickable: true },
  ]);
});

test("in Select a drawing is listed as one, numbered apart from the buildings", () => {
  const { editor } = bench(
    documentOf(
      {
        op: "drawRectangle",
        corners: [
          [-2, 2],
          [2, -1],
        ],
        eaveHeight: 3,
      },
      {
        op: "drawLine",
        points: [
          [10, 0],
          [14, 0],
        ],
      },
    ),
  );

  editor.act("level.buildings");

  expect(editor.view.listed).toMatchObject([
    { kind: "building", name: "building", number: 1, depth: 0 },
    { kind: "part", name: "part", number: 1, depth: 1 },
    { kind: "building", name: "drawing", number: 1, depth: 0 },
  ]);
});

test("in Select the Modules level lists each roof face under its building, which it does not pick", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.modules");

  expect(editor.view.listed).toEqual([
    { id: A.building, kind: "building", name: "building", number: 1, depth: 0, pickable: false },
    { id: A.face, kind: "face", name: "face", number: 1, depth: 1, pickable: true },
    { id: B.building, kind: "building", name: "building", number: 2, depth: 0, pickable: false },
    { id: B.face, kind: "face", name: "face", number: 1, depth: 1, pickable: true },
  ]);
});

test("in Select the list follows an edit and an undo", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");

  const before = editor.view.listed;

  // The list is the same object while nothing changed.
  editor.act("level.buildings");

  expect(editor.view.listed).toBe(before);

  clickAt(editor, ON_A);
  editor.act("delete");

  // A house of one part goes with it.
  expect(editor.view.listed.map(({ id }) => id)).toEqual([B.building, B.part]);

  editor.act("undo");

  expect(editor.view.listed).toEqual(before);
});

test("in Select a building's row selects the building, and its part's row the part", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");
  editor.select(B.building);

  expect(editor.view.inspected).toEqual([
    { id: B.building, kind: "building", building: B.building },
  ]);
  expect(editor.view.outline.selected).toEqual([...B.meshes]);

  editor.select(A.part);

  expect(editor.view.selection).toEqual([A.part]);
  // Still the level it was picked in.
  expect(editor.view).toMatchObject({ level: "buildings", filter: "dach" });
});

test("in Select a roof face's row in Modules selects it and opens no roof view, as a click opens none", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.modules");
  editor.select(B.face);

  expect(editor.view.selection).toEqual([B.face]);
  expect(editor.view.cameras["main"]?.kind).toBe("3d");
});

test("in Select a row the filter does not pick selects nothing", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.modules");
  editor.select(A.building);

  expect(editor.view.selection).toEqual([]);
});

test("in Move a drag in a level reads the scene's list once, at its end", () => {
  const { editor, calls } = bench(twoHouses());

  editor.act("level.buildings");
  clickAt(editor, ON_A);
  key(editor, "m");
  calls.length = 0;
  pointer(editor, "up", dragArrow(editor, "x", [0.5, 1, 1.5, 2]));

  // Its previews leave the list as it was; the commit reads it again.
  expect(named(calls).filter((name) => name === "elements")).toHaveLength(1);
});

test("in Select the first building is called Haus, later ones Gebäude 2 and on, a drawing Zeichnung", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");

  expect(editor.view.listed.filter(({ depth }) => depth === 0).map((row) => rowWords(row))).toEqual(
    ["Haus", "Gebäude 2"],
  );
});
