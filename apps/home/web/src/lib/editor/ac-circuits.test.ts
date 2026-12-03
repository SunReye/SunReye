/// <reference types="bun" />
// AC circuits in the editor (ADR 34, #972): micro-inverters wired into them in the Wire mode as
// modules are into strings, a tap on a module under one selecting the micro-inverter, a drag wiring them
// into a new circuit (#1023);
// listed beside the strings under Verdrahtung, added, renamed and deleted there; a module under a
// micro-inverter labelled with its circuit. Each step is one undo step. Every test names its mode
// (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Engine, Operation } from "@sunreye/scene";
import { labelNumbers } from "../../../../../../packages/builder/src/editor/label-numbers.ts";
import { aimedAt, clickAt, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { microInverter, microInverterTyped } from "./modules.harness.ts";
import { MIDDLES, onSouth, wiring } from "./wire.harness.ts";

/** Micro-inverter type 21, and micro-inverters 22, 23 and 24 on modules 15, 16 and 17; 18 to 20
 * are bare. */
const MICROS: readonly Operation[] = [
  microInverterTyped("M1"),
  { op: "attach", ids: [15, 16, 17], type: 21 },
];

const GARAGE: Operation = { op: "addAcCircuit", name: "Garage" };
const CARPORT: Operation = { op: "addAcCircuit", name: "Carport" };

/** AC circuit `id`'s micro-inverters in wiring order. */
function microsOf(engine: Readonly<Engine>, id: number): readonly number[] | undefined {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "acCircuit" ? value.microInverters : undefined;
}

/** Wire with micro-inverters 23 and 22 to wire, in that order, over circuits 25 "Garage" and
 * 26 "Carport". */
function selected(more: readonly Operation[] = [GARAGE, CARPORT]): ReturnType<typeof wiring> {
  const benched = wiring([...MICROS, ...more]);

  clickAt(benched.editor, onSouth(MIDDLES[16]));
  clickAt(benched.editor, onSouth(MIDDLES[15]));

  return benched;
}

test("in Wire a tap on a module under a micro-inverter selects the micro-inverter, a second lets it go", () => {
  const { editor } = selected([]);

  expect(editor.view.toWire).toEqual([23, 22]);
  expect(editor.view.toWireKind).toBe("microInverter");
  // Its modules are outlined.
  expect(editor.view.toWireModules).toEqual([16, 15]);

  clickAt(editor, onSouth(MIDDLES[16]));

  expect(editor.view.toWire).toEqual([22]);
});

test("in Wire a drag across modules under micro-inverters wires them, in the order crossed, into a new circuit", () => {
  const { editor, engine } = wiring(MICROS);

  aimedAt(editor, "down", onSouth(MIDDLES[17]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "move", onSouth(MIDDLES[15]));
  aimedAt(editor, "up", onSouth(MIDDLES[15]));

  expect(editor.view.made).toBe(25);
  expect(microsOf(engine, 25)).toEqual([24, 23, 22]);
});

test("in Wire a selection never holds both modules and micro-inverters", () => {
  const { editor } = selected([]);

  // A bare module tapped starts the selection over with it.
  clickAt(editor, onSouth(MIDDLES[18]));

  expect(editor.view.toWire).toEqual([18]);
  expect(editor.view.toWireKind).toBeUndefined();

  clickAt(editor, onSouth(MIDDLES[15]));

  expect(editor.view.toWire).toEqual([22]);

  // A drag keeps to the kind it started on: bare module 19 is passed over.
  aimedAt(editor, "down", onSouth(MIDDLES[16]));
  aimedAt(editor, "move", onSouth(MIDDLES[19]));
  aimedAt(editor, "move", onSouth(MIDDLES[17]));

  expect(editor.view.toWire).toEqual([23, 24]);
});

test("in Wire the micro-inverters to wire go into a new circuit in their order, one undo step", () => {
  const { editor, engine, calls } = selected([]);

  calls.length = 0;
  editor.act("wire.new");

  expect(applied(calls)).toEqual([{ op: "wire", ids: [23, 22], into: "new" }]);
  expect(microsOf(engine, 25)).toEqual([23, 22]);
  expect(editor.view.toWire).toBeUndefined();
  expect(editor.view.wiring?.circuits.map(({ id, count }) => [id, count])).toEqual([[25, 2]]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.wiring?.circuits).toEqual([]);
});

test("in Wire the micro-inverters to wire go into a circuit chosen, and are unwired again", () => {
  const { editor, engine, calls } = selected();

  editor.act("wire.into.26");

  expect(microsOf(engine, 26)).toEqual([23, 22]);
  expect(editor.view.wiring?.circuits.find(({ id }) => id === 26)?.count).toBe(2);

  clickAt(editor, onSouth(MIDDLES[16]));
  calls.length = 0;
  editor.act("wire.unwire");

  expect(applied(calls)).toEqual([{ op: "unwire", ids: [23] }]);
  expect(microsOf(engine, 26)).toEqual([22]);
});

test("in Wire the menu offers the circuit picked first, the others, a new one, unwiring and dropping, and drop lets them go", () => {
  const { editor } = selected();

  // The row of "Carport" clicked picks it.
  editor.select(26);

  expect(editor.view.wiring?.picked).toBe(26);
  // A circuit without micro-inverters has no module to hang a label at.
  expect(editor.view.labels.main?.labels ?? []).toEqual([]);

  aimedAt(editor, "down", onSouth(MIDDLES[18]), { button: 2 });
  aimedAt(editor, "up", onSouth(MIDDLES[18]), { button: 2 });

  expect(editor.view.menu?.items).toEqual([
    { action: "wire.into.26", name: "Carport", enter: true },
    { action: "wire.into.25", name: "Garage" },
    { action: "wire.new" },
    { action: "wire.unwire" },
    { action: "wire.drop" },
  ]);
  expect(editor.view.toWire).toEqual([23, 22]);

  editor.act("wire.drop");

  expect(editor.view.toWire).toBeUndefined();
});

test("in Wire the Strings level lists each circuit with its colour and count, and a row that selects the micro-inverters on none", () => {
  const { editor } = wiring([...MICROS, GARAGE, { op: "wire", ids: [24, 22], into: 25 }]);

  expect(editor.view.wiring?.circuits).toEqual([
    {
      id: 25,
      values: { kind: "acCircuit", name: "Garage", microInverters: [24, 22] },
      colour: "var(--chart-1)",
      count: 2,
      modules: [17, 15],
    },
  ]);
  expect(editor.view.wiring?.unwiredMicroInverters).toEqual([23]);
  // Modules under micro-inverters are no unwired modules.
  expect(editor.view.wiring?.unwired).toEqual([18, 19, 20]);

  editor.act("wire.unwiredMicroInverters");

  expect(editor.view.toWire).toEqual([23]);
  expect(editor.view.toWireKind).toBe("microInverter");
});

test("in Wire a circuit is added, renamed and deleted from the Strings level, each one undo step", () => {
  const { editor, engine, calls } = wiring([...MICROS, { op: "wire", ids: [22], into: "new" }]);

  calls.length = 0;
  editor.enter({ addAcCircuit: "Garage" });
  editor.enter({ ids: [26], property: "name", value: "Carport" });
  editor.enter({ deleteAcCircuit: 25 });

  expect(applied(calls)).toEqual([
    { op: "addAcCircuit", name: "Garage" },
    { op: "set", ids: [26], property: "name", value: "Carport" },
    { op: "delete", ids: [25] },
  ]);
  expect(editor.view.wiring?.circuits.map(({ values }) => values.name)).toEqual(["Carport"]);
  expect(editor.view.wiring?.unwiredMicroInverters).toEqual([22, 23, 24]);

  key(editor, "z", { ctrl: true });

  expect(microsOf(engine, 25)).toEqual([22]);
});

test("in Select a module under a micro-inverter is labelled with its circuit and place, or no circuit", () => {
  const { editor } = wiring([...MICROS, GARAGE, { op: "wire", ids: [24, 22], into: 25 }]);

  editor.act("level.modules");
  clickAt(editor, onSouth(MIDDLES[15]));

  const [label] = editor.view.labels.main?.labels ?? [];

  expect(label?.says.wired).toEqual({ name: "Garage", place: 2, of: 2 });

  clickAt(editor, onSouth(MIDDLES[16]));

  const [bare] = editor.view.labels.main?.labels ?? [];

  expect(bare?.says.wired).toBeUndefined();
  expect(bare === undefined ? [] : labelNumbers(bare.says)).toEqual(["Ohne AC-Kreis"]);
});

test("in Select a module under a micro-inverter offers no string on its page: it is in none by design", () => {
  const { editor } = wiring(MICROS);

  editor.act("level.modules");
  clickAt(editor, onSouth(MIDDLES[15]));

  expect(editor.view.restring).toBeUndefined();

  clickAt(editor, onSouth(MIDDLES[18]));

  expect(editor.view.restring?.string).toBeUndefined();
  expect(editor.view.restring?.strings).toEqual([]);
});

test("in Wire a drag across both modules of a micro-inverter serving two gathers it once, and its circuit holds both modules", () => {
  // Micro-inverter 22 of type 21, serving two, on modules 18 and 19.
  const { editor } = wiring([
    microInverterTyped("M2", 2),
    { op: "attach", ids: [18, 19], type: 21 },
  ]);

  // One micro-inverter crossed: the drag gathers it, as a tap does.
  aimedAt(editor, "down", onSouth(MIDDLES[18]));
  aimedAt(editor, "move", onSouth(MIDDLES[19]));
  aimedAt(editor, "up", onSouth(MIDDLES[19]));

  expect(editor.view.toWire).toEqual([22]);
  expect(editor.view.toWireModules).toEqual([18, 19]);

  editor.act("wire.new");

  expect(editor.view.wiring?.circuits.map(({ modules }) => modules)).toEqual([[18, 19]]);
});

test("in Wire the Strings level lists a micro-inverter's limits beside its circuit once each, naming every micro-inverter over it, and those on none beside their row", () => {
  // The module's 13.92 A short-circuit current is over 13 A.
  const narrow: Operation = {
    op: "addType",
    type: {
      kind: "microInverter",
      ...microInverter("M13"),
      inputs: [{ ...microInverter("M13").inputs[0]!, maxCurrent: 13 }],
    },
  };

  const { editor } = wiring([
    narrow,
    { op: "attach", ids: [15, 16, 17], type: 21 },
    GARAGE,
    { op: "wire", ids: [24, 22], into: 25 },
  ]);

  const current = { code: "micro_inverter_over_input_current", figure: 13.92, limit: 13 } as const;

  // 22 and 24 alike over one limit make one line that names them both.
  expect(editor.view.wiring?.circuits[0]?.checks).toEqual([{ ...current, ids: [25, 22, 24] }]);
  expect(editor.view.wiring?.unwiredMicroInverterChecks).toEqual([
    { ...current, ids: [23] },
    { code: "micro_inverter_on_no_circuit", ids: [23] } as const,
  ]);
});

test("in Wire micro-inverters on no circuit make one line for each limit beside their row, naming each", () => {
  const { editor } = wiring(MICROS);

  expect(editor.view.wiring?.unwiredMicroInverters).toEqual([22, 23, 24]);
  expect(editor.view.wiring?.unwiredMicroInverterChecks).toEqual([
    { code: "micro_inverter_on_no_circuit", ids: [22, 23, 24] },
  ]);
});
