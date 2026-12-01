/// <reference types="bun" />
// Rack fields in the editor (#987, ADR 35 *Racks*): added from a level face's menu in Module at the
// face spot, listed with their numbers, sized by handles as one drag, never moved, turned or
// copied. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { groupsOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { rowWords, titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { ON_ROOF } from "./roof-windows.harness.ts";
import { roofed } from "./chimneys.harness.ts";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { ON_FLAT, ON_RACK, RACKED, flat, racked } from "./racks.harness.ts";
import { dragHandle, standing } from "./resize.harness.ts";

const RIGHT = { button: 2 } as const;

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

/** The rack's modules by row and column, as the engine reads them. */
function modulesOf(engine: ReturnType<typeof bench>["engine"]): readonly (readonly number[])[] {
  const reading = engine.read([RACKED.rack]);
  const value = "refused" in reading ? undefined : reading.derived.get(RACKED.rack);

  return value?.kind === "rackField" ? value.modules : [];
}

test("in Select a level face's menu in Module adds a rack field at the face spot, picked, in one undo step", () => {
  const { editor, engine, calls } = bench(flat());
  const before = saved(engine);

  editor.filter("module");
  clickAt(editor, ON_FLAT, RIGHT);

  expect(menuOf(editor)).toContain("add.rackField");

  calls.length = 0;
  editor.act("add.rackField", "menu");

  expect(applied(calls)).toMatchObject([
    { op: "add", object: { kind: "rackField" }, place: { part: RACKED.part, face: RACKED.face } },
  ]);
  expect(editor.view.selection).toEqual([RACKED.rack]);
  expect(editor.view.inspected).toMatchObject([
    { id: RACKED.rack, kind: "rackField", values: { kind: "rackField" } },
  ]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before.replace('"nextId":13', '"nextId":22'));
});

test("in Select a pitched face's menu offers no rack field, nor Dach's on a level face", () => {
  const sloped = bench(roofed()).editor;

  sloped.filter("module");
  clickAt(sloped, ON_ROOF, RIGHT);

  expect(menuOf(sloped)).not.toContain("add.rackField");

  const { editor } = bench(flat());

  editor.filter("dach");
  clickAt(editor, ON_FLAT, RIGHT);

  expect(menuOf(editor)).not.toContain("add.rackField");
});

test("in Select a click on a racked module in Module picks the module", () => {
  const { editor } = bench(racked());

  editor.filter("module");
  clickAt(editor, ON_RACK);

  expect(editor.view.selection).toEqual([RACKED.module]);
});

test("in Select the Modules level lists a rack field under its building with its numbers", () => {
  const { editor } = bench(racked());

  editor.act("level.modules");

  const row = editor.view.listed.find(({ id }) => id === RACKED.rack);

  expect(row).toMatchObject({ kind: "rackField", depth: 1, pickable: true });
  expect(row === undefined ? "" : rowWords(row)).toBe("Gestellfeld 1");

  editor.select(RACKED.rack);

  expect(titlesOf(editor.view).title).toBe("Gestellfeld 1");

  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ field, value }) => [field, value])).toEqual([
    ["rackWidth", 4.6],
    ["rackLength", 4.31],
    [undefined, 15],
    [undefined, 2.61],
  ]);
});

test("in Select a rack field is sized and deleted, and neither moved nor turned", () => {
  const { editor } = bench(racked());

  editor.filter("module");
  editor.act("level.modules");
  editor.select(RACKED.rack);

  expect(editor.view.unavailable).toEqual({ move: "wrong_kind", rotate: "wrong_kind" });

  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["rackWidth", RACKED.rack],
    ["rackLength", RACKED.rack],
  ]);
});

test("in Resize a rack field's width handle makes a column more as one undo step", () => {
  const { editor, engine } = bench(racked());
  const before = saved(engine);

  editor.filter("module");
  editor.act("level.modules");
  editor.select(RACKED.rack);
  key(editor, "s");

  // Its east side 1.2 m east: 5.8 m holds five columns 1.134 m wide, 2 cm apart.
  pointer(editor, "up", dragHandle(editor, "rackWidth", RACKED.rack, [[1.2, 0, 0]]));

  expect(modulesOf(engine)).toEqual([
    [14, 15, 16, 17, 22],
    [18, 19, 20, 21, 23],
  ]);

  key(editor, "z", { ctrl: true });

  // Undone, the ids the new column took stay taken.
  expect(saved(engine)).toBe(before.replace('"nextId":22', '"nextId":24'));
});
