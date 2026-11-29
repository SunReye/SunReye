/// <reference types="bun" />
// Openings in the inspector (#945, ADR 31 *Lists*, *The inspector's numbers*): listed under their
// building by kind, and their width, height and sill typed as Resize sizes them, one undo step
// each. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { groupsOf, notesOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { rowWords, titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { HOUSE, ON_PANE, windowed } from "./openings.harness.ts";

/** A front door on the south wall, opening 14, and a second window on the west wall, 15. */
const more = () =>
  windowed(
    {
      op: "add",
      object: { kind: "opening", opening: "frontDoor" },
      place: { part: 2, edge: 8, offset: 7 },
    },
    {
      op: "add",
      object: { kind: "opening", opening: "window" },
      place: { part: 2, edge: 7, offset: 1 },
    },
  );

test("in Select the Buildings level lists a building's openings after its parts, each by its kind", () => {
  const { editor } = bench(more());

  editor.act("level.buildings");

  expect(editor.view.listed.slice(2)).toEqual([
    { id: 13, kind: "opening", name: "window", number: 1, depth: 1, pickable: true },
    { id: 14, kind: "opening", name: "frontDoor", number: 1, depth: 1, pickable: true },
    { id: 15, kind: "opening", name: "window", number: 2, depth: 1, pickable: true },
  ]);
  expect(editor.view.listed.slice(2).map((row) => rowWords(row))).toEqual([
    "Fenster 1",
    "Haustür 1",
    "Fenster 2",
  ]);
});

test("in Select an opening's row clicked selects it, and the inspector is titled by its row", () => {
  const { editor } = bench(more());

  editor.act("level.buildings");
  editor.select(14);

  expect(editor.view.selection).toEqual([14]);
  expect(titlesOf(editor.view).title).toBe("Haustür 1");

  // Outside its level's list it is named by its kind.
  editor.act("root");
  clickAt(editor, ON_PANE);

  expect(titlesOf(editor.view).title).toBe("Fenster");
});

test("in Select an opening shows its width, height and sill to type into", () => {
  const { editor } = bench(windowed());

  clickAt(editor, ON_PANE);

  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ label, field, value }) => [label, field, value])).toEqual([
    ["Breite", "openingWidth", 1.2],
    ["Höhe", "openingHeight", 1.4],
    ["Brüstung", "sill", 0.9],
  ]);
});

test("in Select a typed width, height and sill are Resize's, one undo step each", () => {
  const { editor, engine, calls } = bench(windowed());

  clickAt(editor, ON_PANE);
  calls.length = 0;
  editor.enter({ id: HOUSE.first, field: "openingWidth", value: 2 });
  editor.enter({ id: HOUSE.first, field: "openingHeight", value: 1 });
  editor.enter({ id: HOUSE.first, field: "sill", value: 1.5 });

  expect(applied(calls)).toEqual([
    { op: "resize", id: HOUSE.first, handle: "width", value: 2 },
    { op: "resize", id: HOUSE.first, handle: "height", value: 1 },
    { op: "resize", id: HOUSE.first, handle: "sill", value: 1.5 },
  ]);
  expect(editor.view.inspected).toMatchObject([{ values: { width: 2, height: 1, sill: 1.5 } }]);

  editor.act("undo");

  expect(editor.view.inspected).toMatchObject([{ values: { width: 2, height: 1, sill: 0.9 } }]);
  expect(saved(engine)).toContain('"height":1.0,"sill":0.9');
});

test("in Select a typed size that breaks a rule changes nothing and says why", () => {
  const { editor, engine } = bench(windowed());
  const before = saved(engine);

  clickAt(editor, ON_PANE);
  // The wall is 3 m high.
  editor.enter({ id: HOUSE.first, field: "openingHeight", value: 2.5 });

  expect(saved(engine)).toBe(before);
  expect(editor.view.refused).toEqual({ code: "above_wall_top", ids: [HOUSE.first, HOUSE.south] });
  expect(editor.view.red).toEqual([HOUSE.south, HOUSE.first]);
});

test("in Select an opening a lowered eave leaves too high is said to need a new place", () => {
  const { editor } = bench(windowed());

  clickAt(editor, ON_PANE);
  editor.enter({ id: HOUSE.part, field: "eaveHeight", value: 2 });

  const [one] = editor.view.inspected;

  expect(one?.values).toMatchObject({ kind: "opening", needsNewPlace: true });
  expect(notesOf(editor.view.inspected)).toEqual(["Braucht einen neuen Platz."]);
});
