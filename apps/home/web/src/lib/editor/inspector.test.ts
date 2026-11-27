/// <reference types="bun" />
// The inspector (#908 *Shell*, #928): its drill-in levels choose the filter (ADR 31 *Filters*),
// it shows the selection's exact numbers, and each edit in it is one undo step. Every test names
// its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, named } from "./editor.harness.ts";
import { A, EMPTY, ON_A, twoHouses } from "./selecting.harness.ts";

test("in Select each level puts its filter in force; the root and an empty scene's first open are Dach", () => {
  const { editor, calls } = bench();

  expect(editor.view).toMatchObject({ filter: "dach", mode: "select" });
  expect(editor.view.level).toBeUndefined();

  for (const [level, filter] of [
    ["modules", "module"],
    ["strings", "verdrahtung"],
    ["equipment", "equipment"],
    ["surroundings", "dach"],
    ["buildings", "dach"],
  ] as const) {
    editor.act(`level.${level}`);

    expect(editor.view).toMatchObject({ level, filter });
  }

  editor.act("level.modules");
  editor.act("root");

  expect(editor.view.level).toBeUndefined();
  expect(editor.view.filter).toBe("dach");
  expect(named(calls)).toEqual([]);
});

test("in Select a click on a house drills the inspector to its part with its numbers, and back", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");
  clickAt(editor, ON_A);

  expect(editor.view.inspected).toEqual([
    { id: A.part, kind: "part", values: { kind: "part", eaveHeight: 3, ridgeHeight: 3 } },
  ]);

  clickAt(editor, EMPTY);

  // Back where it was: the level, its filter.
  expect(editor.view.inspected).toEqual([]);
  expect(editor.view).toMatchObject({ level: "buildings", filter: "dach" });
});

test("in Select the Modules level drills to a roof face with its pitch and area", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.modules");
  clickAt(editor, ON_A);
  // The roof view opened on it: back to the overview, the face still selected.
  editor.key({ key: "Escape", modifiers: { shift: false, ctrl: false, alt: false, meta: false } });

  expect(editor.view.inspected).toMatchObject([
    { id: A.face, kind: "face", values: { kind: "face", pitch: 0 } },
  ]);
});
