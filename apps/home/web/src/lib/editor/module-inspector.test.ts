/// <reference types="bun" />
// Modules in the inspector (ADR 31 *Lists*, ADR 35, #957): the Modules level lists each face's
// module field under its building; a module picked is titled so; a face selected shades the roof
// it keeps free of modules. Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import { groupsOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { DATASHEET, ROOF, row, SOUTH, TYPED } from "./modules.harness.ts";

/** A typed roof with a row of two modules, 15 and 16, in field 14 on the south face. */
const laid = (): string => documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5]));

test("in Select the Modules level lists a face's module field under its building", () => {
  const { editor } = bench(laid());

  editor.act("level.modules");

  expect(editor.view.listed.filter(({ kind }) => kind === "moduleField")).toMatchObject([
    {
      id: 14,
      kind: "moduleField",
      name: "moduleField",
      number: 1,
      depth: 1,
      pickable: true,
      fact: { count: 2 },
    },
  ]);
});

test("in Select a module picked in Module is titled a module", () => {
  const { editor } = bench(laid());

  editor.filter("module");
  clickAt(editor, [2.5, 4.5, 6.5]);

  expect(editor.view.selection).toEqual([15]);
  expect(titlesOf(editor.view).title).toBe("Modul");
});

test("in Select a roof face's setback shows in the inspector, typed in as one undo step", () => {
  const { editor, engine, calls } = bench(documentOf(ROOF, TYPED));

  const setback = (): number | undefined => {
    const reading = engine.read([SOUTH]);
    const value = "refused" in reading ? undefined : reading.derived.get(SOUTH);

    return value?.kind === "face" ? value.setback : undefined;
  };

  editor.filter("module");
  clickAt(editor, [5, 4.5, 6.5]);

  const [face] = editor.view.inspected;

  expect(face === undefined ? [] : groupsOf(face)[0]?.rows).toContainEqual({
    label: "Abstand zum Rand",
    field: "setback",
    value: 0.3,
    digits: 2,
    unit: "m",
  });

  calls.length = 0;
  editor.enter({ id: SOUTH, field: "setback", value: 0.5 });

  expect(applied(calls)).toEqual([{ op: "set", ids: [SOUTH], property: "setback", value: 0.5 }]);
  expect(setback()).toBe(0.5);

  key(editor, "z", { ctrl: true });

  expect(setback()).toBe(0.3);
});

/** A second datasheet, as the core's library would offer it. */
const OTHER = { ...DATASHEET, name: "AIKO-A440-MAH54Dw" };

test("in Select the Modules level lists the document's module types and offers the library's others, one added by value as one undo step", () => {
  const { editor, engine, calls } = bench(documentOf(ROOF, TYPED), {
    // The core may hold two types of one name: one is offered.
    library: [DATASHEET, OTHER, OTHER],
  });

  editor.act("level.modules");

  expect(editor.view.listed.filter(({ kind }) => kind === "moduleType")).toEqual([
    {
      id: 13,
      kind: "moduleType",
      name: "moduleType",
      number: 1,
      depth: 0,
      pickable: false,
      label: DATASHEET.name,
    },
  ]);
  expect(editor.view.library).toEqual([OTHER]);

  calls.length = 0;
  editor.enter({ moduleType: OTHER });

  expect(applied(calls)).toEqual([{ op: "addType", type: { kind: "module", ...OTHER } }]);
  expect(editor.view.library).toEqual([]);
  expect(engine.elements().filter(({ kind }) => kind === "moduleType")).toHaveLength(2);

  key(editor, "z", { ctrl: true });

  expect(editor.view.library).toEqual([OTHER]);
});

test("in Select a module type in use is not deleted, and says why; one unused is", () => {
  const { editor, engine } = bench(documentOf(ROOF, TYPED, row([5, 6.5]), TYPED));

  const types = (): number[] =>
    engine
      .elements()
      .filter(({ kind }) => kind === "moduleType")
      .map(({ id }) => id);

  editor.act("level.modules");
  editor.enter({ deleteType: 13 });

  expect(editor.view.refused?.code).toBe("type_in_use");
  expect(types()).toEqual([13, 16]);

  editor.enter({ deleteType: 16 });

  expect(types()).toEqual([13]);
});

test("in Select a roof face selected shades the roof it keeps free, read again once its setback is set", () => {
  const { editor } = bench(documentOf(ROOF, TYPED));

  editor.filter("module");

  expect(editor.view.keptFree).toBeUndefined();

  clickAt(editor, [5, 4.5, 6.5]);

  const kept = editor.view.keptFree ?? [];

  expect(kept.length).toBeGreaterThan(0);

  editor.enter({ id: SOUTH, field: "setback", value: 0.5 });

  expect(editor.view.keptFree).not.toEqual(kept);

  // Verdrahtung picks no face: the face is dropped from the selection.
  editor.filter("verdrahtung");

  expect(editor.view.keptFree).toBeUndefined();
});

test("in Select a picked module is outlined alone, and a field picked from the list all its modules", () => {
  const { editor } = bench(laid());

  editor.filter("module");
  clickAt(editor, [2.5, 4.5, 6.5]);

  expect(editor.view.selection).toEqual([15]);
  expect(editor.view.outline.selected).toEqual([15]);

  editor.act("level.modules");
  editor.select(14);

  expect(editor.view.outline.selected).toEqual([15, 16]);
});
