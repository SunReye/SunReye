/// <reference types="bun" />
// Balconies in the inspector (#947, ADR 31 *Lists*, *The inspector's numbers*): listed under their
// building after its openings, and their width, depth, floor and railing typed as
// Resize sizes them, one undo step each. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { groupsOf, notesOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { rowWords, titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { balconied, ON_SLAB } from "./balconies.harness.ts";
import { HOUSE } from "./openings.harness.ts";

/** A window on the west wall, opening 14. */
const windowed = () =>
  balconied({
    op: "add",
    object: { kind: "opening", opening: "window" },
    place: { part: 2, edge: 7, offset: 1 },
  });

test("in Select the Buildings level lists a building's balconies after its openings", () => {
  const { editor } = bench(windowed());

  editor.act("level.buildings");

  expect(editor.view.listed.slice(2)).toEqual([
    { id: 14, kind: "opening", name: "window", number: 1, depth: 1, pickable: true },
    { id: 13, kind: "balcony", name: "balcony", number: 1, depth: 1, pickable: true },
  ]);
  expect(editor.view.listed.slice(2).map((row) => rowWords(row))).toEqual([
    "Fenster 1",
    "Balkon 1",
  ]);

  editor.select(13);

  expect(editor.view.selection).toEqual([13]);
  expect(titlesOf(editor.view).title).toBe("Balkon 1");

  // Outside its level's list it is named by its kind.
  editor.act("root");
  clickAt(editor, ON_SLAB);

  expect(titlesOf(editor.view).title).toBe("Balkon");
});

test("in Select a balcony shows its width, depth, floor and railing to type into", () => {
  const { editor } = bench(balconied());

  clickAt(editor, ON_SLAB);

  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ label, field, value }) => [label, field, value])).toEqual([
    ["Breite", "balconyWidth", 3],
    ["Tiefe", "depth", 1.2],
    ["Bodenhöhe", "floor", 2.8],
    ["Geländer", "railing", 1],
  ]);
});

test("in Select a typed width, depth, floor and railing are Resize's, one undo step each", () => {
  const { editor, engine, calls } = bench(balconied());

  clickAt(editor, ON_SLAB);
  calls.length = 0;
  editor.enter({ id: HOUSE.first, field: "balconyWidth", value: 2 });
  editor.enter({ id: HOUSE.first, field: "depth", value: 1.5 });
  editor.enter({ id: HOUSE.first, field: "floor", value: 2.5 });
  editor.enter({ id: HOUSE.first, field: "railing", value: 1.1 });

  expect(applied(calls)).toEqual([
    { op: "resize", id: HOUSE.first, handle: "width", value: 2 },
    { op: "resize", id: HOUSE.first, handle: "depth", value: 1.5 },
    { op: "resize", id: HOUSE.first, handle: "floor", value: 2.5 },
    { op: "resize", id: HOUSE.first, handle: "railing", value: 1.1 },
  ]);

  editor.act("undo");

  expect(editor.view.inspected).toMatchObject([
    { values: { width: 2, depth: 1.5, floor: 2.5, railing: 1 } },
  ]);
  expect(saved(engine)).toContain('"floor":2.5,"depth":1.5,"railing":1.0');
});

test("in Select a typed floor above the eave changes nothing and says why", () => {
  const { editor, engine } = bench(balconied());
  const before = saved(engine);

  clickAt(editor, ON_SLAB);
  editor.enter({ id: HOUSE.first, field: "floor", value: 3.5 });

  expect(saved(engine)).toBe(before);
  expect(editor.view.refused).toEqual({ code: "above_wall_top", ids: [HOUSE.first, HOUSE.south] });
});

test("in Select a balcony a lowered eave leaves too high is said to need a new place", () => {
  const { editor } = bench(balconied());

  clickAt(editor, ON_SLAB);
  editor.enter({ id: HOUSE.part, field: "eaveHeight", value: 2.5 });

  expect(editor.view.inspected[0]?.values).toMatchObject({ kind: "balcony", needsNewPlace: true });
  expect(notesOf(editor.view.inspected)).toEqual(["Braucht einen neuen Platz."]);
});
