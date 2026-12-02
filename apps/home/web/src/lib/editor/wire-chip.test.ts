/// <reference types="bun" />
// Wire's chip (ADR 31 *The chip*, #1024): while a drag draws a string, a chip at the pointer
// counts its modules and their cold open-circuit voltage against the inverter's maximum, for a
// circuit its micro-inverters against the most one takes; those past the limit are drawn red,
// and letting go wires those that fit and says how many did not. The module's cold open-circuit
// voltage is 40.82 V × (1 + 0.22 % × 35) = 43.96 V: an inverter of 100 V takes two. Every test
// names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { microInverter } from "./modules.harness.ts";
import { MIDDLES, modulesOf, onSouth, wiring } from "./wire.harness.ts";

const INPUT = { maxCurrent: 16, minVoltage: 50, maxVoltage: 850, startVoltage: 60 };

/** An inverter of 100 V at most, with one input. */
const SMALL = [{ id: 1, name: "Klein", limits: { maxInputVoltage: 100, inputs: [INPUT] } }];

/** A drag from module 15 across 16 to 17, held at 17. */
function across(editor: ReturnType<typeof wiring>["editor"], init = {}): void {
  aimedAt(editor, "down", onSouth(MIDDLES[15]), init);
  aimedAt(editor, "move", onSouth(MIDDLES[16]), init);
  aimedAt(editor, "move", onSouth(MIDDLES[17]), init);
}

test("in Wire a drag's chip counts its modules and their cold voltage against the inverter's maximum, those past it red", () => {
  const { editor } = wiring([], { devices: SMALL });

  across(editor);

  const { chip } = editor.view;

  expect(chip && { ...chip, coldVoltage: Math.round(chip.coldVoltage ?? 0) }).toMatchObject({
    count: 3,
    coldVoltage: 132,
    maxVoltage: 100,
    past: true,
    touch: false,
  });
  expect(editor.view.pastLimit).toEqual([17]);
});

test("in Wire letting a drag go past the limit wires those that fit and says how many did not", () => {
  const { editor, engine, calls } = wiring([], { devices: SMALL });

  across(editor);
  aimedAt(editor, "up", onSouth(MIDDLES[17]));

  expect(applied(calls)).toEqual([{ op: "wire", ids: [15, 16], into: "new" }]);
  expect(modulesOf(engine, 21)).toEqual([15, 16]);
  expect(editor.view.unfit).toEqual({ count: 1, microInverter: false });
  expect(editor.view.chip).toBeUndefined();
  expect(editor.view.pastLimit).toBeUndefined();
});

test("in Wire without an inverter's limits the chip counts only, and every module crossed is wired", () => {
  const { editor, engine } = wiring();

  across(editor);

  expect(editor.view.chip).toMatchObject({ count: 3, past: false });
  expect(editor.view.chip?.maxVoltage).toBeUndefined();

  aimedAt(editor, "up", onSouth(MIDDLES[17]));

  expect(modulesOf(engine, 21)).toEqual([15, 16, 17]);
  expect(editor.view.unfit).toBeUndefined();
});

test("in Wire a drag across micro-inverters counts them against the most one circuit takes", () => {
  // Type 21, two to a circuit, on 15 to 17: micro-inverters 22 to 24.
  const { editor } = wiring([
    { op: "addType", type: { kind: "microInverter", ...microInverter("M1"), maxOnCircuit: 2 } },
    { op: "attach", ids: [15, 16, 17], type: 21 },
  ]);

  across(editor);

  expect(editor.view.chip).toMatchObject({ count: 3, most: 2, past: true });
  // The modules under the micro-inverter past the limit.
  expect(editor.view.pastLimit).toEqual([17]);
});

test("in Wire a finger's chip stands above the finger", () => {
  const { editor } = wiring([], { devices: SMALL });

  across(editor, { kind: "touch" });

  expect(editor.view.chip?.touch).toBe(true);
});
