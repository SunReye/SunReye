/// <reference types="bun" />
// Micro-inverters in the editor (ADR 34, #971): their types on the Modules level, from the
// library or entered by hand, attached from the menu, seen and changed on a module's page, a
// marker on their modules told apart from an optimizer's, picked in Verdrahtung, and their
// modules passed over as unwired. Each step is one undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the bench's editor and engine change in place. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import {
  microInverter,
  microInverterTyped,
  optimizerTyped,
  ROOF,
  row,
  TYPED,
} from "./modules.harness.ts";

/** A place on a module of the south face's row, x and z: modules 15, 16 and 17 from x 2 on. */
const onSouth = (x: number): readonly [number, number, number] => [x, 4.5, 6.5];

const [AT_15, AT_16, AT_17] = [onSouth(2), onSouth(3.1), onSouth(4.3)];

/** A row of three modules, 15 to 17 in field 14, micro-inverter types 18 serving one and 19 two. */
const LAID: readonly Operation[] = [
  ROOF,
  TYPED,
  row([2, 6.5], [4.4, 6.5]),
  microInverterTyped("M1"),
  microInverterTyped("M2", 2),
];

const laid = (...more: readonly Operation[]): string => documentOf(...LAID, ...more);

/** 15 and 16 under micro-inverter 20 of type 19. */
const PAIRED: Operation = { op: "attach", ids: [15, 16], type: 19 };

const menuOf = (editor: ReturnType<typeof bench>["editor"]): readonly unknown[] =>
  editor.view.menu?.items ?? [];

/** The micro-inverters of the scene, each with its type and modules. */
function microsOf(engine: ReturnType<typeof bench>["engine"]): unknown[] {
  const ids = engine
    .elements()
    .filter(({ kind }) => kind === "microInverter")
    .map(({ id }) => id);

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  return reading === undefined || "refused" in reading ? [] : [...reading.derived.values()];
}

test("in Select the Modules level lists the document's micro-inverter types and offers the library's others, one added by value as one undo step", () => {
  const M1 = microInverter("M1");
  const M2 = microInverter("M2", 2);

  const { editor, calls } = bench(documentOf(ROOF, TYPED, microInverterTyped("M1")), {
    microInverters: [M1, M2],
  });

  editor.act("level.modules");

  expect(editor.view.optimizing.microInverter.types).toEqual([
    { id: 14, name: "Maker M1", served: 1 },
  ]);
  expect(editor.view.optimizing.microInverter.library).toEqual([M2]);

  calls.length = 0;
  editor.enter({ microInverterType: M2 });

  expect(applied(calls)).toEqual([{ op: "addType", type: { kind: "microInverter", ...M2 } }]);
  expect(editor.view.optimizing.microInverter.types.map(({ name }) => name)).toEqual([
    "Maker M1",
    "Maker M2",
  ]);
  expect(editor.view.optimizing.microInverter.library).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.optimizing.microInverter.library).toEqual([M2]);

  editor.enter({ deleteType: 14 });

  expect(editor.view.optimizing.microInverter.types).toEqual([]);
});

test("in Select the menu on modules selected offers each micro-inverter type, one attached as one undo step", () => {
  const { editor, engine, calls } = bench(laid());

  editor.filter("module");
  clickAt(editor, AT_15);
  clickAt(editor, AT_16, { held: { shift: true } });
  clickAt(editor, AT_16, { button: 2 });

  expect(menuOf(editor)).toContainEqual({ action: "microInverter.attach.18", name: "Maker M1" });
  expect(menuOf(editor)).toContainEqual({ action: "microInverter.attach.19", name: "Maker M2" });
  expect(menuOf(editor)).not.toContainEqual({ action: "microInverter.detach" });

  calls.length = 0;
  editor.act("microInverter.attach.19", "menu");

  expect(applied(calls)).toEqual([{ op: "attach", ids: [15, 16], type: 19 }]);
  expect(microsOf(engine)).toEqual([{ kind: "microInverter", type: 19, modules: [15, 16] }]);
  // Each drawn with a marker of its own, no optimizer's.
  expect(editor.view.optimizing.microInverter.marked).toEqual([15, 16]);
  expect(editor.view.optimizing.optimizer.marked).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(microsOf(engine)).toEqual([]);
  expect(editor.view.optimizing.microInverter.marked).toEqual([]);
});

test("in Select the menu on a module under a micro-inverter offers removing it, its modules kept", () => {
  const { editor, engine } = bench(laid(PAIRED));

  editor.filter("module");
  clickAt(editor, AT_16, { button: 2 });

  expect(menuOf(editor)).toContainEqual({ action: "microInverter.detach" });
  expect(menuOf(editor)).not.toContainEqual({ action: "optimizer.detach" });

  editor.act("microInverter.detach", "menu");

  expect(microsOf(engine)).toEqual([]);
  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(3);
});

test("in Select attaching a micro-inverter to a wired module is refused whole and says so", () => {
  const { editor, engine } = bench(
    laid({ op: "addString", name: "Süd" }, { op: "wire", ids: [17], into: 20 }),
  );

  editor.filter("module");
  clickAt(editor, AT_17);
  editor.enter({ attach: [17], type: 18 });

  expect(editor.view.refused).toEqual({ code: "module_wired", ids: [17] });
  expect(microsOf(engine)).toEqual([]);
});

test("in Select a module's page shows its micro-inverter and takes it off", () => {
  const { editor, engine } = bench(laid());

  editor.filter("module");
  clickAt(editor, AT_17);

  // Without one, the types serving one module.
  expect(editor.view.optimizing.one).toEqual({
    optimizer: { types: [] },
    microInverter: { types: [{ id: 18, name: "Maker M1", served: 1 }] },
  });

  editor.enter({ attach: [17], type: 18 });

  expect(microsOf(engine)).toEqual([{ kind: "microInverter", type: 18, modules: [17] }]);
  expect(editor.view.optimizing.one).toEqual({
    optimizer: { types: [] },
    microInverter: { device: 20, type: 18, types: [{ id: 18, name: "Maker M1", served: 1 }] },
  });

  editor.enter({ detach: 20 });

  expect(microsOf(engine)).toEqual([]);
});

test("in Select a module with an optimizer is offered no micro-inverter, and one with a micro-inverter no optimizer", () => {
  const { editor } = bench(laid(optimizerTyped("P1"), { op: "attach", ids: [17], type: 20 }));

  editor.filter("module");
  clickAt(editor, AT_17);

  expect(editor.view.optimizing.one?.microInverter.types).toEqual([]);

  clickAt(editor, AT_15);
  editor.enter({ attach: [15], type: 18 });

  expect(editor.view.optimizing.one?.optimizer.types).toEqual([]);
});

test("in Select a micro-inverter of two takes another type serving two, as one undo step", () => {
  const { editor, engine } = bench(laid(microInverterTyped("M3", 2), PAIRED));

  editor.filter("module");
  clickAt(editor, AT_15);

  expect(editor.view.optimizing.one?.microInverter.types.map(({ id }) => id)).toEqual([19, 20]);

  editor.enter({ ids: [21], property: "microInverterType", value: 20 });

  expect(microsOf(engine)).toEqual([{ kind: "microInverter", type: 20, modules: [15, 16] }]);

  key(editor, "z", { ctrl: true });

  expect(microsOf(engine)).toEqual([{ kind: "microInverter", type: 19, modules: [15, 16] }]);
});

test("in Select a click in Verdrahtung on a module under a micro-inverter picks the micro-inverter, deleted alone", () => {
  const { editor, engine } = bench(laid(PAIRED));

  editor.filter("verdrahtung");
  clickAt(editor, AT_16);

  expect(editor.view.selection).toEqual([20]);
  expect(titlesOf(editor.view).title).toBe("Mikrowechselrichter");
  expect(editor.view.inspected[0]?.values).toEqual({
    kind: "microInverter",
    type: 19,
    modules: [15, 16],
  });

  // A module without one is picked as a module.
  clickAt(editor, AT_17);

  expect(editor.view.selection).toEqual([17]);

  clickAt(editor, AT_15);
  key(editor, "Delete");

  expect(microsOf(engine)).toEqual([]);
  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(3);
});

test("in Wire the modules under a micro-inverter are not counted or selected among those in no string", () => {
  const { editor } = bench(laid({ op: "attach", ids: [15], type: 18 }));

  editor.act("level.strings");

  expect(editor.view.wiring?.unwired).toEqual([16, 17]);

  editor.act("wire.unwired");

  expect(editor.view.toWire).toEqual([16, 17]);
});
