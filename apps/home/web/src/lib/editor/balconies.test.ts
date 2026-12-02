/// <reference types="bun" />
// Balconies in the editor (#947, ADR 35 *Balconies*): picked in Dach, added at the wall spot from
// the menu and in the first free place from the add list, and duplicated as an opening is. Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { balconied, bare, ON_SLAB } from "./balconies.harness.ts";
import { HOUSE, ON_WALL } from "./openings.harness.ts";

const RIGHT = { button: 2 } as const;

/** A value to the millimetre. */
const milli = (value: number): number => Math.round(value * 1e3) / 1e3;

test("in Select a click on a balcony in Dach picks it, and from Module too, the level following", () => {
  const { editor } = bench(balconied());

  clickAt(editor, ON_SLAB);

  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.inspected).toMatchObject([
    { id: HOUSE.first, kind: "balcony", values: { kind: "balcony", floor: 2.8 } },
  ]);
  expect(editor.view.outline.selected).toEqual([HOUSE.first]);

  const module = bench(balconied()).editor;

  module.filter("module");
  clickAt(module, ON_SLAB);

  expect(module.view).toMatchObject({ level: "buildings", selection: [HOUSE.first] });
});

test("in Select a balcony's menu moves, sizes, duplicates and deletes it", () => {
  const { editor, engine } = bench(balconied());

  clickAt(editor, ON_SLAB, RIGHT);

  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate", why: "wrong_kind" },
    { action: "resize" },
    { action: "editShape", why: "wrong_kind" },
    { action: "duplicate" },
    { action: "delete" },
    { action: "properties" },
  ]);

  editor.act("delete", "menu");

  expect(saved(engine)).toBe(bare().replace('"nextId":13', '"nextId":14'));
});

test("in Select a balcony chosen from a wall's menu stands with its middle at the wall spot, its railing under the eave, picked", () => {
  const { editor, engine, calls } = bench(bare());

  clickAt(editor, ON_WALL, RIGHT);

  expect(editor.view.menu?.items.at(-1)).toEqual({ action: "add.balcony" });

  calls.length = 0;
  editor.act("add.balcony", "menu");

  expect(applied(calls)).toMatchObject([{ op: "add", object: { kind: "balcony" } }]);
  expect(editor.view.selection).toEqual([HOUSE.first]);

  // 8 m along the south wall: it begins 1.5 m before. The wall is 3 m high: its floor is 2 m up,
  // so its railing stays under the eave (#953).
  const [one] = editor.view.inspected;
  const stands = one?.values?.kind === "balcony" ? [one.values.offset, one.values.floor] : [];

  expect(stands.map((value) => milli(value))).toEqual([6.5, 2]);
  expect(editor.view.properties).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(bare().replace('"nextId":13', '"nextId":14'));
});

test("in Select a balcony that does not fit at the wall spot is not added, and the menu says why", () => {
  const { editor, engine } = bench(balconied());
  const before = saved(engine);

  // On the wall under the balcony: one there would overlap it.
  clickAt(editor, [-1, 1.5, 4], RIGHT);
  editor.act("add.balcony", "menu");

  expect(saved(engine)).toBe(before);
  expect(editor.view.menu?.items).toContainEqual({
    action: "add.balcony",
    why: "overlapping_balcony",
  });
  // The balcony in the way is drawn red.
  expect(editor.view.red).toEqual([HOUSE.first]);
});

test("in Select a balcony from the add list takes the first free place on a wall, picked", () => {
  const { editor, calls } = bench(bare());

  editor.act("level.buildings");
  calls.length = 0;
  editor.act("add.balcony");

  expect(applied(calls)).toEqual([
    { op: "add", object: { kind: "balcony" }, place: { on: HOUSE.building } },
  ]);
  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.inspected).toMatchObject([
    { values: { kind: "balcony", edge: HOUSE.west, offset: 0.5 } },
  ]);
});

test("in Select Duplicate copies a balcony to the first free place to its right, the copy picked", () => {
  const { editor, calls } = bench(balconied());

  clickAt(editor, ON_SLAB);
  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [HOUSE.first] }]);
  expect(editor.view.selection).toEqual([HOUSE.first + 1]);
  expect(editor.view.inspected).toMatchObject([{ values: { kind: "balcony", offset: 5.2 } }]);
});
