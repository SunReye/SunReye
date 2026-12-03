/// <reference types="bun" />
// The empty ground's menu on every level (ADR 31 *The menu*, #1017): the drawing tools stand in it
// whatever the level, and an action another level owns changes to that level first. Every test
// names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { EMPTY, twoHouses } from "./selecting.harness.ts";
import { onLevel } from "./levels.harness.ts";
import { labelOf } from "../../../../../../packages/builder/src/editor/menu-words.ts";

const RIGHT = { button: 2 } as const;

/** Bare ground, away from the house and the box. */
const BARE = [-14, 0, 8] as const;

/** Zeichnen's rows: Gebäude zeichnen, Freies Dach zeichnen (Line), Zaun. */
const DRAWINGS: readonly string[] = ["rectangle", "line", "fence"];

const LEVELS = ["buildings", "surroundings", "equipment", "modules", "strings"] as const;

test("in Select a right click on empty ground offers the drawing tools on every editing level", () => {
  for (const level of LEVELS) {
    const { editor } = onLevel(level);

    clickAt(editor, BARE, RIGHT);

    const offered: string[] = editor.view.menu?.items.map(({ action }) => action) ?? [];
    const drawn = offered.filter((action) => DRAWINGS.includes(action));

    expect([level, drawn]).toEqual([level, [...DRAWINGS]]);
  }
});

test("in Select Linie chosen from the empty ground's menu on Modules goes to Buildings and draws a line", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, BARE, RIGHT);
  editor.act("line", "menu");

  expect(editor.view).toMatchObject({ level: "buildings", filter: "dach", mode: "line" });
  expect(editor.view.menu).toBeUndefined();
});

test("in Select a ready roof chosen from the empty ground's menu on Strings goes to Buildings and stands where the ground was clicked", () => {
  const { editor, calls } = onLevel("strings");

  clickAt(editor, BARE, RIGHT);
  calls.length = 0;
  editor.act("roof.pultdach", "menu");

  const [placed] = applied(calls);

  expect(placed).toMatchObject({
    op: "placeRoof",
    corner: [expect.closeTo(BARE[0] - 5, 3), expect.closeTo(BARE[2] - 4, 3)],
  });
  expect(editor.view).toMatchObject({ level: "buildings", filter: "dach" });
});

test("in Select a host without levels keeps the ground's menu to what its filter offers", () => {
  const { editor } = bench(twoHouses(), { unlevelled: true });

  editor.filter("module");
  clickAt(editor, [-8, 0, 8], RIGHT);

  expect(editor.view.menu).toBeUndefined();
});

test("in Select a box chosen from the ground's menu in Module goes to Surroundings and stands at the ground spot, picked", () => {
  const { editor, calls } = bench(twoHouses());

  editor.act("level.modules");
  clickAt(editor, EMPTY, RIGHT);
  calls.length = 0;
  editor.act("add.box", "menu");

  expect(applied(calls)).toMatchObject([{ op: "add", object: { obstacle: { kind: "box" } } }]);
  expect(editor.view).toMatchObject({ level: "surroundings", filter: "dach" });
  expect(editor.view.selection).toHaveLength(1);
});

test("in Select the ground's Zeichnen rows read Gebäude zeichnen, Freies Dach zeichnen and Zaun", () => {
  const words = [{ action: "rectangle" }, { action: "line" }, { action: "fence" }] as const;

  expect(words.map((item) => labelOf(item, false))).toEqual([
    "Gebäude zeichnen",
    "Freies Dach zeichnen",
    "Zaun",
  ]);
});
