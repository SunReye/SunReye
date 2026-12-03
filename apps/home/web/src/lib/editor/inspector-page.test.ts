/// <reference types="bun" />
// The inspector's rows and page heads (#1025, ADR 35 *The inspector*): a pointer over a row
// outlines its object, a page's menu button opens the selection's menu, what stands on a building
// is listed by kind and count, and a header says how many or the facts. Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { headingOf } from "../../../../../../packages/builder/src/editor/menu-shape.ts";
import { plusOf } from "../../../../../../packages/builder/src/editor/plus.ts";
import { headOf, subOf } from "../../../../../../packages/builder/src/editor/page-head.ts";
import {
  countsOf,
  entriesOf,
  rowsOfKind,
  walledOf,
} from "../../../../../../packages/builder/src/editor/row-groups.ts";
import { bench, documentOf } from "./editor.harness.ts";
import { GABLE, HOUSE } from "./openings.harness.ts";
import { B, twoHouses } from "./selecting.harness.ts";

const at = (edge: number, offset: number): Operation => ({
  op: "add",
  object: { kind: "opening", opening: "window" },
  place: { part: HOUSE.part, edge, offset },
});

test("in Select a pointer over a list row outlines its object faintly, and off it takes the outline away", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");
  editor.over(B.building);

  expect(editor.view.outline.hovered).toEqual([...B.meshes]);
  expect(editor.view.selection).toEqual([]);

  editor.over();

  expect(editor.view.outline.hovered).toEqual([]);
});

test("in Select the page's menu button opens the selection's menu, titled by its name and facts", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");
  editor.select(B.building);
  editor.menu([40, 40]);

  const { menu } = editor.view;

  expect(menu).toMatchObject({ at: [40, 40], about: true });
  expect(menu?.items.map(({ action }) => action)).toContain("delete");
  expect(headingOf(editor.view)).toMatchObject({ name: "Gebäude 2" });
  // The selection stays.
  expect(editor.view.selection).toEqual([B.part]);
});

test("in Select the Buildings level lists what stands on a building by kind and count, its openings by wall", () => {
  const { editor } = bench(
    documentOf(GABLE, at(HOUSE.south, 7), at(HOUSE.south, 1), at(HOUSE.west, 2)),
  );

  editor.act("level.buildings");

  const { listed } = editor.view;

  expect(entriesOf(listed)).toMatchObject([
    { row: { id: HOUSE.building, kind: "building" } },
    { counted: { building: HOUSE.building, name: "face", count: 2 } },
    { counted: { building: HOUSE.building, name: "opening", count: 3 } },
  ]);
  expect(countsOf(listed, HOUSE.building).map(({ name }) => name)).toEqual(["face", "opening"]);

  const walls = walledOf(rowsOfKind(listed, HOUSE.building, "opening"));

  expect(walls.map(({ wall, rows }) => [wall.direction, rows.map(({ id }) => id)])).toEqual([
    ["west", [15]],
    ["south", [14, 13]],
  ]);
});

test("in Select a list's header says how many, and a page's its facts", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");

  expect(subOf(editor.view)).toBe("2 Gebäude");

  editor.act("level.modules");

  expect(subOf(editor.view)).toBe("2 Dachflächen");

  editor.act("level.buildings");
  editor.select(B.building);

  expect(subOf(editor.view)).toBe("Traufe 3,00 m · First 3,00 m");
});

/** The actions a plus menu offers. */
const offered = (view: Parameters<typeof plusOf>[0]): string[] =>
  plusOf(view).flatMap(({ items }) =>
    items.map((add) => ("action" in add ? add.action : add.label)),
  );

test("in Select the plus menus offer a level's own adds, a building's wall adds and a roof face's", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");

  expect(offered(editor.view)).toContain("rectangle");
  expect(offered(editor.view)).not.toContain("roof.satteldach");

  editor.select(B.building);

  expect(offered(editor.view)).toContain("add.window");
  expect(offered(editor.view)).not.toContain("dormer.schleppgaube");

  editor.act("level.modules");
  editor.select(B.face);

  expect(offered(editor.view)).toContain("add.roofChimney");

  editor.act("level.surroundings");

  expect(offered(editor.view)).toContain("add.box");
});

test("in Select the head of a page names it, where it came from and its facts; a kind's list names its building", () => {
  const { editor } = bench(
    documentOf(GABLE, at(HOUSE.south, 7), at(HOUSE.south, 1), at(HOUSE.west, 2)),
  );

  editor.act("level.buildings");

  expect(headOf(editor.view)).toEqual({ title: "Gebäude", sub: "1 Gebäude" });
  expect(headOf(editor.view, { building: HOUSE.building, name: "opening" })).toEqual({
    title: "Fenster und Türen",
    back: "Haus",
    sub: "3 an 2 Wänden",
  });

  editor.select(HOUSE.building);

  expect(headOf(editor.view)).toEqual({
    title: "Haus",
    back: "Gebäude",
    sub: "Traufe 3,00 m · First 6,00 m",
  });
});
