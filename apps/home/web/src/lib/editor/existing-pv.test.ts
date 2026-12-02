/// <reference types="bun" />
// Existing PV in the editor (#949, ADR 35 *Existing PV*): picked in Module, read in the inspector and
// deleted, and nothing else: no handles in any mode, and the menu and keys refuse the rest. Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { groupsOf, notesOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { rowWords, titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { ROOF, roofed } from "./chimneys.harness.ts";
import { bench, clickAt, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { ON_FIELD, ON_ROOF, fielded } from "./roof-windows.harness.ts";

const RIGHT = { button: 2 } as const;

/** Module with the existing PV picked. */
function picked(): ReturnType<typeof bench> {
  const benched = bench(fielded());

  benched.editor.filter("module");
  clickAt(benched.editor, ON_FIELD);

  return benched;
}

test("in Select a click on existing PV in Module picks it, and from Buildings too, the level following", () => {
  const { editor } = picked();

  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(editor.view.inspected).toMatchObject([
    { id: ROOF.first, kind: "existingPv", values: { kind: "existingPv", width: 2, length: 2 } },
  ]);
  expect(editor.view.outline.selected).toEqual([ROOF.first]);

  editor.act("level.buildings");
  clickAt(editor, ON_FIELD);

  expect(editor.view).toMatchObject({ level: "modules", selection: [ROOF.first] });
});

test("in Select existing PV's menu takes only Delete, and the verbs it refuses say why", () => {
  const { editor, engine } = bench(fielded());

  editor.filter("module");
  clickAt(editor, ON_FIELD, RIGHT);

  expect(editor.view.menu?.items).toEqual([
    { action: "move", why: "wrong_kind" },
    { action: "rotate", why: "wrong_kind" },
    { action: "resize", why: "wrong_kind" },
    { action: "duplicate", why: "wrong_kind" },
    { action: "delete" },
    { action: "properties" },
  ]);

  editor.act("delete", "menu");

  expect(saved(engine)).toBe(roofed().replace('"nextId":13', '"nextId":14'));
});

test("in Select Delete removes existing PV in one undo step", () => {
  const { editor, engine } = picked();
  const before = saved(engine);

  key(editor, "Delete");

  expect(saved(engine)).toBe(roofed().replace('"nextId":13', '"nextId":14'));
  key(editor, "z", { ctrl: true });
  expect(saved(engine)).toBe(before);
});

test("in Move, Rotate and Resize existing PV has no handle, and Ctrl+D copies nothing", () => {
  const { editor, calls } = picked();

  for (const mode of ["m", "r", "s"]) {
    key(editor, mode);

    expect(editor.view.handles).toEqual([]);
  }

  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([]);
});

test("in Select existing PV is not copied from its menu either", () => {
  const { editor, calls } = picked();

  calls.length = 0;
  editor.act("duplicate");

  expect(applied(calls)).toEqual([]);
});

test("in Select the Modules level lists existing PV under its building, named, its sizes read only", () => {
  const { editor } = bench(fielded());

  editor.act("level.modules");

  expect(
    editor.view.listed.map(({ id, kind, depth, pickable }) => [id, kind, depth, pickable]),
  ).toEqual([
    [ROOF.building, "building", 0, false],
    [ROOF.south, "face", 1, true],
    [ROOF.north, "face", 1, true],
    [ROOF.first, "existingPv", 1, true],
  ]);
  expect(editor.view.listed.map((row) => rowWords(row)).at(-1)).toBe("Vorhandene PV 1");

  editor.select(ROOF.first);

  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(titlesOf(editor.view).title).toBe("Vorhandene PV 1");

  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ label, field, value }) => [label, field, value])).toEqual([
    ["Breite", undefined, 2],
    ["Länge", undefined, 2],
  ]);
  expect(notesOf(editor.view.inspected)).toEqual([]);
});

test("in Select the add list and a face's menu offer no existing PV", () => {
  const { editor } = bench(roofed());

  editor.filter("module");
  clickAt(editor, ON_ROOF, RIGHT);

  const actions = editor.view.menu?.items.map(({ action }) => action) ?? [];

  expect(actions.filter((action) => action.startsWith("add."))).toEqual([
    "add.roofChimney",
    "add.roofWindow",
  ]);
});
