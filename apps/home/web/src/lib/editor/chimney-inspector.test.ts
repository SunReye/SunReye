/// <reference types="bun" />
// A roof chimney in the inspector (#948, ADR 31 *Lists*): listed under its building in Module's
// level beside the roof faces, named a Schornstein, its width, depth and height typed in, and one
// that needs a new place says so. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { groupsOf, notesOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { rowWords, titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt } from "./editor.harness.ts";
import { chimneyed, ON_TOP, ROOF } from "./chimneys.harness.ts";

test("in Select the Modules level lists a chimney under its building, and a click on its row picks it", () => {
  const { editor } = bench(chimneyed());

  editor.act("level.modules");

  expect(
    editor.view.listed.map(({ id, kind, name, number, depth, pickable }) => [
      id,
      kind,
      name,
      number,
      depth,
      pickable,
    ]),
  ).toEqual([
    [ROOF.building, "building", "building", 1, 0, false],
    [ROOF.south, "face", "face", 1, 1, true],
    [ROOF.north, "face", "face", 2, 1, true],
    [ROOF.first, "roofChimney", "roofChimney", 1, 1, true],
  ]);
  expect(editor.view.listed.map((row) => rowWords(row)).at(-1)).toBe("Schornstein 1");

  editor.select(ROOF.first);

  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(titlesOf(editor.view).title).toBe("Schornstein 1");
});

test("in Select a chimney shows its width, depth and height to type into", () => {
  const { editor } = bench(chimneyed());

  editor.filter("module");
  clickAt(editor, ON_TOP);

  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ label, field, value }) => [label, field, value])).toEqual([
    ["Breite", "chimneyWidth", 0.6],
    ["Tiefe", "chimneyDepth", 0.6],
    ["Höhe", "chimneyHeight", 1],
  ]);
  expect(notesOf(editor.view.inspected)).toEqual([]);
});

test("in Select a chimney whose face is gone says it needs a new place", () => {
  const { editor } = bench(chimneyed({ op: "delete", ids: [ROOF.south] }));

  editor.act("level.modules");
  editor.select(ROOF.first);

  expect(notesOf(editor.view.inspected)).toEqual(["Braucht einen neuen Platz."]);
});
