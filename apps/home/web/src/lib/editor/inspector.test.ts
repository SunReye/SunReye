/// <reference types="bun" />
// The inspector (#908 *Shell*, #928): its drill-in levels choose the filter (ADR 31 *Filters*),
// it shows the selection's exact numbers, and each edit in it is one undo step. Every test names
// its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Handle } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import { bench, clickAt, key, named, saved } from "./editor.harness.ts";
import { A, EMPTY, ON_A, twoHouses } from "./selecting.harness.ts";

test("in Select each level puts its filter in force; the root and an empty scene's first open are Dach", () => {
  const { editor, calls } = bench();

  calls.length = 0;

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
  // A level's list reads the elements; nothing is edited.
  expect(named(calls).filter((name) => name !== "elements")).toEqual([]);
});

test("in Select a click on a house drills the inspector to its part with its numbers, and back", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.buildings");
  clickAt(editor, ON_A);

  expect(editor.view.inspected).toEqual([
    {
      id: A.part,
      kind: "part",
      values: { kind: "part", eaveHeight: 3, ridgeHeight: 3 },
      building: A.building,
    },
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

/** The heights the gizmo's arrows stand at. */
const arrowsAt = (handles: readonly Handle[]): number[] =>
  handles.flatMap((handle) => (handle.handle === "arrow" ? [handle.from[1]] : []));

test("in Move an eave height typed in the inspector is one undo step and moves the handles", () => {
  const { editor, engine, calls } = bench(twoHouses());
  const before = saved(engine);

  clickAt(editor, ON_A);
  key(editor, "m");

  expect(arrowsAt(editor.view.handles)).toEqual([3, 3]);

  calls.length = 0;
  editor.enter({ id: A.part, field: "eaveHeight", value: 4.5 });

  // The part's building comes from the engine's list.
  const applied = calls.filter(({ name }) => name !== "read" && name !== "elements");

  expect(named(applied)).toEqual(["apply"]);
  expect(applied[0]?.args).toEqual([
    { op: "resize", id: A.building, handle: "eaveHeight", part: A.part, value: 4.5 },
  ]);
  expect(editor.view.inspected).toEqual([
    {
      id: A.part,
      kind: "part",
      values: { kind: "part", eaveHeight: 4.5, ridgeHeight: 4.5 },
      building: A.building,
    },
  ]);
  expect(arrowsAt(editor.view.handles)).toEqual([4.5, 4.5]);
  expect(editor.view).toMatchObject({ mode: "move", unsaved: true });

  editor.act("undo");

  expect(saved(engine)).toBe(before);
  expect(arrowsAt(editor.view.handles)).toEqual([3, 3]);
});

test("in Select a pitch typed for a roof face in the Modules level sets it, one undo step", () => {
  const { engine } = bench();

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const { editor, calls } = bench(saved(engine));

  editor.act("level.modules");
  clickAt(editor, [0, 4, 2.5]);

  const [face] = editor.view.inspected;

  expect(face).toMatchObject({ kind: "face", values: { pitch: 35 } });

  const id = face?.id ?? NaN;

  calls.length = 0;
  editor.enter({ id, field: "pitch", value: 40 });

  const applied = calls.filter(({ name }) => !["read", "elements", "keptFree"].includes(name));

  expect(named(applied)).toEqual(["apply"]);
  expect(applied[0]?.args).toEqual([{ op: "setPitch", face: id, pitch: 40 }]);
  expect(editor.view.inspected).toMatchObject([{ values: { pitch: 40 } }]);

  editor.act("undo");

  expect(editor.view.inspected).toMatchObject([{ values: { pitch: 35 } }]);
});

test("in Select a value the engine refuses changes nothing and says why", () => {
  const { editor, engine } = bench(twoHouses());
  const before = saved(engine);

  clickAt(editor, ON_A);
  editor.enter({ id: A.part, field: "eaveHeight", value: -1 });

  expect(saved(engine)).toBe(before);
  expect(editor.view.refused?.code).toBe("invalid_number");
  expect(editor.view.unsaved).toBe(false);
});

test("in Select the inspector's Back drills out one step at a time: the object, then the level", () => {
  const { editor } = bench(twoHouses());

  editor.act("level.modules");
  editor.act("level.buildings");
  clickAt(editor, ON_A);
  editor.act("back");

  expect(editor.view.selection).toEqual([]);
  expect(editor.view).toMatchObject({ level: "buildings", filter: "dach" });

  editor.act("back");

  expect(editor.view.level).toBeUndefined();
  // At the root there is nothing to go back to.
  expect(editor.view.filter).toBe("dach");
});
