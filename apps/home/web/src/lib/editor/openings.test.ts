/// <reference types="bun" />
// Openings in the editor (#945, ADR 35 *Openings*, *A wall spot*): picked in Dach, added at the
// wall spot from the menu and in the first free place from the add list. Every test names its
// mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { ADD_ACTIONS } from "../../../../../../packages/builder/src/editor/adding.ts";
import { bench, clickAt, documentOf, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { bare, BESIDE, HOUSE, ON_PANE, ON_WALL, windowed } from "./openings.harness.ts";

const RIGHT = { button: 2 } as const;

const ADDS = [
  "add.window",
  "add.frenchWindow",
  "add.frontDoor",
  "add.garageDoor",
  "add.balcony",
] as const;

/** A value to the millimetre. */
const milli = (value: number): number => Math.round(value * 1e3) / 1e3;

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a click on an opening in Dach picks it, and a click beside it its part", () => {
  const { editor } = bench(windowed());

  clickAt(editor, ON_PANE);

  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.inspected).toMatchObject([
    { id: HOUSE.first, kind: "opening", values: { kind: "opening", opening: "window" } },
  ]);
  // Its own mesh is outlined.
  expect(editor.view.outline.selected).toEqual([HOUSE.first]);

  clickAt(editor, ON_WALL);

  expect(editor.view.selection).toEqual([HOUSE.part]);
});

test("in Select an opening's menu moves, sizes and deletes it, and Delete takes it out alone", () => {
  const { editor, engine } = bench(windowed());

  clickAt(editor, ON_PANE, RIGHT);

  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate", why: "wrong_kind" },
    { action: "resize" },
    { action: "editShape", why: "wrong_kind" },
    { action: "duplicate", why: "wrong_kind" },
    { action: "delete" },
    { action: "properties" },
  ]);
  // On an opening nothing is added: the spot is a wall's.
  expect(editor.view.wallSpot).toBeUndefined();

  editor.act("delete", "menu");

  expect(saved(engine)).toBe(bare().replace('"nextId":13', '"nextId":14'));
  expect(editor.view.selection).toEqual([]);
});

test("in Module an opening is not picked, and nothing behind it", () => {
  const { editor } = bench(windowed());

  editor.filter("module");
  clickAt(editor, ON_PANE);

  expect(editor.view.selection).toEqual([]);
});

test("in Select a right click on a wall in Dach offers the four openings and a balcony after its part's verbs", () => {
  const { editor } = bench(bare());

  clickAt(editor, ON_WALL, RIGHT);

  expect(editor.view.selection).toEqual([HOUSE.part]);
  expect(menuOf(editor).slice(-5)).toEqual([...ADDS]);
  // The add list lists the same five, in this order.
  expect(ADD_ACTIONS).toEqual([...ADDS]);

  // Where the filter picks no openings, a wall offers none.
  editor.filter("module");
  clickAt(editor, ON_WALL, RIGHT);

  expect(menuOf(editor).filter((action) => action.startsWith("add."))).toEqual([]);
});

test("in Select a window chosen from a wall's menu stands with its middle at the wall spot, picked, in one undo step", () => {
  const { editor, engine, calls } = bench(bare());

  clickAt(editor, ON_WALL, RIGHT);
  calls.length = 0;
  editor.act("add.window", "menu");

  // 8 m along the south wall from x = -5, 1.5 m up, to a mesh's single precision.
  const [added] = applied(calls);
  const spot = added?.op === "add" && "spot" in added.place ? added.place.spot : undefined;

  expect(added).toMatchObject({ op: "add", object: { kind: "opening", opening: "window" } });
  expect(spot && [spot.part, spot.wall, milli(spot.along), milli(spot.height)]).toEqual([
    HOUSE.part,
    HOUSE.south,
    8,
    1.5,
  ]);
  expect(editor.view.selection).toEqual([HOUSE.first]);

  // Its middle is the spot's: it begins 0.6 m before it, its sill 0.7 m under it.
  const [one] = editor.view.inspected;
  const stands = one?.values?.kind === "opening" ? [one.values.offset, one.values.sill] : [];

  expect(stands.map((value) => milli(value))).toEqual([7.4, 0.8]);
  // The inspector is not pulled up, the menu is closed and the spot forgotten.
  expect(editor.view.properties).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.wallSpot).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(bare().replace('"nextId":13', '"nextId":14'));
});

test("in Select an opening that does not fit at the wall spot is not added, and the menu says why", () => {
  const { editor, engine } = bench(windowed());
  const before = saved(engine);

  // Beside the window: one with its middle here would share wall with it.
  clickAt(editor, BESIDE, RIGHT);
  editor.act("add.window", "menu");

  expect(saved(engine)).toBe(before);
  expect(editor.view.menu?.items.filter(({ action }) => action.startsWith("add."))).toEqual([
    { action: "add.window", why: "overlapping_opening" },
    { action: "add.frenchWindow" },
    { action: "add.frontDoor" },
    { action: "add.garageDoor" },
    { action: "add.balcony" },
  ]);
  // The other opening is drawn red, and the spot is still the wall's.
  expect(editor.view.red).toEqual([HOUSE.first]);
  expect(editor.view.wallSpot).toMatchObject({ wall: HOUSE.south });

  // One refused says why in place of being chosen.
  editor.act("add.frontDoor", "menu");

  expect(saved(engine)).toBe(before);
  expect(editor.view.menu?.items).toContainEqual({
    action: "add.frontDoor",
    why: "overlapping_opening",
  });
});

test("in Select an opening from the add list takes the first free place on a wall, picked", () => {
  const { editor, calls } = bench(bare());

  editor.act("level.buildings");

  expect(editor.view.openings).toBe(true);

  calls.length = 0;
  editor.act("add.frontDoor");

  // Nothing is selected: the first building's walls are looked through.
  expect(applied(calls)).toEqual([
    {
      op: "add",
      object: { kind: "opening", opening: "frontDoor" },
      place: { on: HOUSE.building },
    },
  ]);
  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.inspected).toMatchObject([
    { values: { opening: "frontDoor", edge: HOUSE.west, offset: 0.5 } },
  ]);
});

test("in Select the add list adds on the selected part, and on the part of a selected opening", () => {
  const { editor, calls } = bench(windowed());

  clickAt(editor, ON_WALL);
  calls.length = 0;
  editor.act("add.window");

  expect(applied(calls)).toMatchObject([{ place: { on: HOUSE.part } }]);

  // The new window is selected: the next one goes on its part too.
  calls.length = 0;
  editor.act("add.window");

  expect(applied(calls)).toMatchObject([{ place: { on: HOUSE.part } }]);
});

test("in Select the add list offers no openings without a building or where none is picked", () => {
  const { editor, calls } = bench();

  expect(editor.view.openings).toBe(false);

  editor.act("add.window");

  expect(applied(calls)).toEqual([]);

  const housed = bench(bare());

  housed.editor.filter("module");

  expect(housed.editor.view.openings).toBe(false);
});

test("in Select an opening no wall has room for is not added and says why", () => {
  const { editor, engine } = bench(
    documentOf({
      op: "drawRectangle",
      corners: [
        [-1, 1],
        [1, -1],
      ],
      eaveHeight: 3,
    }),
  );

  const before = saved(engine);

  // Its walls are 2 m long: a garage door is 2.5 m wide.
  editor.act("add.garageDoor");

  expect(saved(engine)).toBe(before);
  expect(editor.view.refused).toEqual({ code: "no_room", ids: [1] });
});

test("in Select Ctrl+D on an opening copies nothing: its Duplicate waits for #946", () => {
  const { editor, engine, calls } = bench(windowed());
  const before = saved(engine);

  clickAt(editor, ON_PANE);
  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([]);
  expect(saved(engine)).toBe(before);
});
