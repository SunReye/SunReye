/// <reference types="bun" />
// Optimizers in the editor (ADR 34, #969): their types on the Modules level, from the library or
// entered by hand, attached from the menu, seen and changed on a module's page, a marker on their
// modules, and picked in Verdrahtung. Each step is one undo step. Every test names its mode
// (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the bench's editor and engine change in place. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { optimizer, optimizerTyped, ROOF, row, TYPED } from "./modules.harness.ts";

/** A place on a module of the south face's row, x and z: modules 15, 16 and 17 from x 2 on. */
const onSouth = (x: number): readonly [number, number, number] => [x, 4.5, 6.5];

const [AT_15, AT_16, AT_17] = [onSouth(2), onSouth(3.1), onSouth(4.3)];

/** A row of three modules, 15 to 17 in field 14, optimizer types 18 serving one and 19 two. */
const LAID: readonly Operation[] = [
  ROOF,
  TYPED,
  row([2, 6.5], [4.4, 6.5]),
  optimizerTyped("P1"),
  optimizerTyped("P2", 2),
];

const laid = (...more: readonly Operation[]): string => documentOf(...LAID, ...more);

/** 15 and 16 under optimizer 20 of type 19. */
const PAIRED: Operation = { op: "attach", ids: [15, 16], type: 19 };

const menuOf = (editor: ReturnType<typeof bench>["editor"]): readonly unknown[] =>
  editor.view.menu?.items ?? [];

/** The optimizers of the scene, each with its type and modules. */
function optimizersOf(engine: ReturnType<typeof bench>["engine"]): unknown[] {
  const ids = engine
    .elements()
    .filter(({ kind }) => kind === "optimizer")
    .map(({ id }) => id);

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  return reading === undefined || "refused" in reading ? [] : [...reading.derived.values()];
}

test("in Select the Modules level lists the document's optimizer types and offers the library's others, one added by value as one undo step", () => {
  const P1 = optimizer("P1");
  const P2 = optimizer("P2", 2);

  const { editor, calls } = bench(documentOf(ROOF, TYPED, optimizerTyped("P1")), {
    optimizers: [P1, P2],
  });

  editor.act("level.modules");

  expect(editor.view.devices.optimizer.types).toEqual([{ id: 14, name: "Maker P1", served: 1 }]);
  expect(editor.view.devices.optimizer.library).toEqual([P2]);

  calls.length = 0;
  editor.enter({ optimizerType: P2 });

  expect(applied(calls)).toEqual([{ op: "addType", type: { kind: "optimizer", ...P2 } }]);
  expect(editor.view.devices.optimizer.types.map(({ name }) => name)).toEqual([
    "Maker P1",
    "Maker P2",
  ]);
  expect(editor.view.devices.optimizer.library).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.devices.optimizer.library).toEqual([P2]);

  editor.enter({ deleteType: 14 });

  expect(editor.view.devices.optimizer.types).toEqual([]);
});

test("in Select the menu on modules selected offers each optimizer type, one attached as one undo step", () => {
  const { editor, engine, calls } = bench(laid());

  editor.filter("module");
  clickAt(editor, AT_15);
  clickAt(editor, AT_16, { held: { shift: true } });
  clickAt(editor, AT_16, { button: 2 });

  expect(menuOf(editor)).toContainEqual({ action: "optimizer.attach.18", name: "Maker P1" });
  expect(menuOf(editor)).toContainEqual({ action: "optimizer.attach.19", name: "Maker P2" });
  expect(menuOf(editor)).not.toContainEqual({ action: "optimizer.detach" });

  calls.length = 0;
  editor.act("optimizer.attach.19", "menu");

  expect(applied(calls)).toEqual([{ op: "attach", ids: [15, 16], type: 19 }]);
  expect(optimizersOf(engine)).toEqual([{ kind: "optimizer", type: 19, modules: [15, 16] }]);
  // Each drawn with a marker.
  expect(editor.view.devices.optimizer.marked).toEqual([15, 16]);

  key(editor, "z", { ctrl: true });

  expect(optimizersOf(engine)).toEqual([]);
  expect(editor.view.devices.optimizer.marked).toEqual([]);
});

test("in Select the menu on a module under an optimizer offers removing it, its modules kept", () => {
  const { editor, engine } = bench(laid(PAIRED));

  editor.filter("module");
  clickAt(editor, AT_16, { button: 2 });

  expect(menuOf(editor)).toContainEqual({ action: "optimizer.detach" });

  editor.act("optimizer.detach", "menu");

  expect(optimizersOf(engine)).toEqual([]);
  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(3);
});

test("in Select a module's page shows its optimizer and changes it to none or another type serving as many", () => {
  const { editor, engine } = bench(laid());

  editor.filter("module");
  clickAt(editor, AT_17);

  // Without one, the types serving one module.
  expect(editor.view.devices.one).toEqual({
    optimizer: { types: [{ id: 18, name: "Maker P1", served: 1 }] },
    microInverter: { types: [] },
  });

  editor.enter({ attach: [17], type: 18 });

  expect(optimizersOf(engine)).toEqual([{ kind: "optimizer", type: 18, modules: [17] }]);
  expect(editor.view.devices.one).toEqual({
    optimizer: { device: 20, type: 18, types: [{ id: 18, name: "Maker P1", served: 1 }] },
    microInverter: { types: [] },
  });

  editor.enter({ detach: 20 });

  expect(optimizersOf(engine)).toEqual([]);
});

test("in Select an optimizer of two takes another type serving two, as one undo step", () => {
  const { editor, engine } = bench(laid(optimizerTyped("P3", 2), PAIRED));

  editor.filter("module");
  clickAt(editor, AT_15);

  expect(editor.view.devices.one?.optimizer.types.map(({ id }) => id)).toEqual([19, 20]);

  editor.enter({ ids: [21], property: "optimizerType", value: 20 });

  expect(optimizersOf(engine)).toEqual([{ kind: "optimizer", type: 20, modules: [15, 16] }]);
});

test("in Select a click in Verdrahtung on a module under an optimizer picks the optimizer, deleted alone", () => {
  const { editor, engine } = bench(laid(PAIRED));

  editor.filter("verdrahtung");
  clickAt(editor, AT_16);

  expect(editor.view.selection).toEqual([20]);
  expect(titlesOf(editor.view).title).toBe("Optimierer");
  expect(editor.view.inspected[0]?.values).toEqual({
    kind: "optimizer",
    type: 19,
    modules: [15, 16],
  });

  // A module without one is picked as a module.
  clickAt(editor, AT_17);

  expect(editor.view.selection).toEqual([17]);

  clickAt(editor, AT_15);
  key(editor, "Delete");

  expect(optimizersOf(engine)).toEqual([]);
  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(3);
});

test("in Select an optimizer over its input voltage lists its check beside its string on the Strings level", () => {
  // Two modules in series open at some 88 V at −10 °C, over 80 V.
  const narrow: Operation = {
    op: "addType",
    type: { kind: "optimizer", ...optimizer("P80", 2), maxInputVoltage: 80 },
  };

  const { editor } = bench(
    laid(
      narrow,
      { op: "attach", ids: [15, 16], type: 20 },
      { op: "addString", name: "Süd" },
      { op: "wire", ids: [15], into: 22 },
    ),
  );

  editor.act("level.strings");

  const [south] = editor.view.wiring?.onNoInput ?? [];

  expect(south?.id).toBe(22);
  expect(south?.checks?.map(({ code, ids }) => [code, ids])).toEqual([
    ["on_no_input", [22]],
    ["optimizer_over_input_voltage", [22, 21]],
  ]);
});

test("in Select two optimizers alike over one limit make one line beside their string", () => {
  // One module opens at some 44 V at −10 °C, over 40 V.
  const narrow: Operation = {
    op: "addType",
    type: { kind: "optimizer", ...optimizer("P40", 1), maxInputVoltage: 40 },
  };

  const { editor } = bench(
    laid(
      narrow,
      { op: "attach", ids: [15, 16], type: 20 },
      { op: "addString", name: "Süd" },
      { op: "wire", ids: [15, 16], into: 23 },
    ),
  );

  editor.act("level.strings");

  const [south] = editor.view.wiring?.onNoInput ?? [];

  expect(south?.id).toBe(23);
  expect(south?.checks?.map(({ code, ids }) => [code, ids])).toEqual([
    ["on_no_input", [23]],
    ["optimizer_over_input_voltage", [23, 21]],
  ]);
});

test("in Select an optimizer on modules in no string has its own row with its checks on the Strings level", () => {
  // Two modules in series open at some 88 V at −10 °C, over 80 V.
  const narrow: Operation = {
    op: "addType",
    type: { kind: "optimizer", ...optimizer("P80", 2), maxInputVoltage: 80 },
  };

  const { editor } = bench(laid(narrow, { op: "attach", ids: [15, 16], type: 20 }));

  editor.act("level.strings");

  expect(editor.view.wiring?.unstrungOptimizers).toEqual([21]);
  expect(editor.view.wiring?.unstrungOptimizerChecks?.map(({ code, ids }) => [code, ids])).toEqual([
    ["optimizer_over_input_voltage", [21]],
  ]);

  // Wired, it stands beside its string instead.
  editor.enter({ addString: "Süd" });
  editor.enter({ wire: [15], into: 22 });

  expect(editor.view.wiring?.unstrungOptimizers).toEqual([]);
  expect(editor.view.wiring?.unstrungOptimizerChecks).toBeUndefined();
});
