/// <reference types="bun" />
// Roof windows in the editor (#949, ADR 35 *Roof windows*, ADR 31 *A face spot*): picked in Module,
// added at the face spot from a face's menu and nearest a selected face's middle from the add list,
// copied, listed and sized by typed values. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { entriesOf } from "../../../../../../packages/builder/src/editor/row-groups.ts";
import { groupsOf, notesOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import {
  COUNTED_WORDS,
  rowWords,
  titlesOf,
} from "../../../../../../packages/builder/src/editor/row-words.ts";
import { chimneyed, ROOF, roofed } from "./chimneys.harness.ts";
import { bench, clickAt, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { ON_PANE, ON_ROOF, windowed } from "./roof-windows.harness.ts";

const RIGHT = { button: 2 } as const;

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a click on a window picks it from any level and the level follows to Buildings", () => {
  const { editor } = bench(windowed());

  editor.filter("module");
  clickAt(editor, ON_PANE);

  expect(editor.view).toMatchObject({ level: "buildings", selection: [ROOF.first] });
  expect(editor.view.inspected).toMatchObject([
    { id: ROOF.first, kind: "roofWindow", values: { kind: "roofWindow", width: 0.78 } },
  ]);

  editor.act("level.modules");
  clickAt(editor, ON_PANE);

  expect(editor.view).toMatchObject({ level: "buildings", selection: [ROOF.first] });

  editor.act("level.buildings");
  clickAt(editor, ON_PANE);

  expect(editor.view).toMatchObject({ level: "buildings", selection: [ROOF.first] });
});

test("in Select a right click on a window from Modules lands on Buildings with its menu", () => {
  const { editor } = bench(windowed());

  editor.act("level.modules");
  clickAt(editor, ON_PANE, RIGHT);

  expect(editor.view).toMatchObject({ level: "buildings", selection: [ROOF.first] });
  expect(menuOf(editor)).toEqual(["move", "rotate", "resize", "duplicate", "delete"]);
});

test("in Select a Shift-click on a window from Modules does not add it to a selection there", () => {
  const { editor } = bench(windowed());

  editor.act("level.modules");
  clickAt(editor, ON_ROOF);
  clickAt(editor, ON_PANE, { held: { shift: true } });

  expect(editor.view).toMatchObject({ level: "modules", selection: [ROOF.south] });
});

test("in Select Modules does not list a window, and Buildings lists it under the building", () => {
  const { editor } = bench(windowed());

  editor.act("level.modules");

  expect(editor.view.listed.map(({ id, kind }) => [id, kind])).toEqual([
    [ROOF.building, "building"],
    [ROOF.south, "face"],
    [ROOF.north, "face"],
  ]);

  editor.act("level.buildings");

  expect(
    editor.view.listed
      .filter(({ kind }) => kind === "roofWindow")
      .map(({ id, depth, pickable }) => [id, depth, pickable]),
  ).toEqual([[ROOF.first, 1, true]]);
});

test("in Select a window's menu moves, turns, sizes, copies and deletes it", () => {
  const { editor, engine } = bench(windowed());

  editor.filter("module");
  clickAt(editor, ON_PANE, RIGHT);

  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize" },
    { action: "duplicate" },
    { action: "delete" },
  ]);

  editor.act("delete", "menu");

  expect(saved(engine)).toBe(roofed().replace('"nextId":13', '"nextId":14'));
});

test("in Select a window chosen from a face's menu lies with its centre at the face spot, picked, in one undo step", () => {
  const { editor, engine, calls } = bench(roofed());

  editor.filter("module");
  clickAt(editor, ON_ROOF, RIGHT);

  expect(menuOf(editor)).toContain("add.roofChimney");
  expect(menuOf(editor)).toContain("add.roofWindow");

  calls.length = 0;
  editor.act("add.roofWindow", "menu");

  const [added] = applied(calls);

  expect(added).toMatchObject({
    op: "add",
    object: { kind: "roofWindow" },
    place: { part: ROOF.part, face: ROOF.south },
  });
  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(editor.view.inspected).toMatchObject([
    { kind: "roofWindow", values: { kind: "roofWindow" } },
  ]);
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.level).toBe("buildings");

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(roofed().replace('"nextId":13', '"nextId":14'));
});

test("in Select a window that overlaps a chimney at the face spot is not added, and the menu says why", () => {
  const { editor, engine } = bench(chimneyed());
  const before = saved(engine);

  // 0.5 m east of the chimney's middle: a window 0.78 m wide there crosses its box.
  editor.filter("module");
  clickAt(editor, [0.5, 4.5, 2], RIGHT);
  editor.act("add.roofWindow", "menu");

  expect(saved(engine)).toBe(before);
  expect(editor.view.menu?.items).toContainEqual({
    action: "add.roofWindow",
    why: "overlapping_roof_item",
  });
});

test("in Select the add list adds a window nearest the selected face's middle, picked", () => {
  const { editor, calls } = bench(roofed());

  editor.act("level.modules");

  expect(editor.view.roofItems).toBe(false);

  clickAt(editor, ON_ROOF);

  expect(editor.view.roofItems).toBe(true);

  calls.length = 0;
  editor.act("add.roofWindow");

  expect(applied(calls)).toEqual([
    { op: "add", object: { kind: "roofWindow" }, place: { on: ROOF.south } },
  ]);
  expect(editor.view.selection).toEqual([ROOF.first]);
});

test("in Select Duplicate and Ctrl+D copy a window beside it and pick the copy", () => {
  const { editor, calls } = bench(windowed());

  editor.filter("module");
  clickAt(editor, ON_PANE);
  calls.length = 0;
  editor.act("duplicate");

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [ROOF.first] }]);
  expect(editor.view.selection).toEqual([ROOF.first + 1]);

  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [ROOF.first + 1] }]);
});

test("in Select a window's width and length are typed as Resize sizes it", () => {
  const { editor, calls } = bench(windowed());

  editor.filter("module");
  clickAt(editor, ON_PANE);
  calls.length = 0;
  editor.enter({ id: ROOF.first, field: "windowWidth", value: 1 });
  editor.enter({ id: ROOF.first, field: "windowLength", value: 1.5 });

  expect(applied(calls)).toEqual([
    { op: "resize", id: ROOF.first, handle: "width", value: 1 },
    { op: "resize", id: ROOF.first, handle: "length", value: 1.5 },
  ]);
  expect(editor.view.inspected).toMatchObject([{ values: { width: 1, length: 1.5 } }]);
});

test("in Select the Buildings list counts a building's roof windows beside its openings", () => {
  const { editor } = bench(windowed());

  editor.act("level.buildings");

  const counted = entriesOf(editor.view.listed).flatMap((entry) =>
    "counted" in entry
      ? [{ name: String(COUNTED_WORDS[entry.counted.name]()), count: entry.counted.count }]
      : [],
  );

  expect(counted).toEqual([
    { name: "Dachflächen", count: 2 },
    { name: "Dachflächenfenster", count: 1 },
  ]);
});

test("in Select the Buildings level lists a window under its building, named, with its sizes to type", () => {
  const { editor } = bench(windowed());

  editor.act("level.buildings");

  const row = editor.view.listed.find(({ kind }) => kind === "roofWindow");

  expect(row && rowWords(row)).toBe("Dachflächenfenster 1");

  editor.select(ROOF.first);

  expect(titlesOf(editor.view).title).toBe("Dachflächenfenster 1");

  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ label, field, value }) => [label, field, value])).toEqual([
    ["Breite", "windowWidth", 0.78],
    ["Länge", "windowLength", 1.18],
  ]);
  expect(notesOf(editor.view.inspected)).toEqual([]);
});

test("in Select a window whose face is gone says it needs a new place", () => {
  const { editor } = bench(windowed({ op: "delete", ids: [ROOF.south] }));

  editor.act("level.buildings");
  editor.select(ROOF.first);

  expect(notesOf(editor.view.inspected)).toEqual(["Braucht einen neuen Platz."]);
});
