/// <reference types="bun" />
// The plant's inverters as the editor's Strings level wires strings to them (ADR 34, #959): each
// device the capabilities document gives a DC side or PV series, with the limits of its inputs.
import { expect, test } from "bun:test";
import { invertersOf } from "./inverters.ts";

const INPUT = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

const device = (id: number, name: string) => ({
  id,
  name,
  connection: 1,
  profile: "p",
  unit: 1,
});

/** A device's capabilities: `series`, and an inverter's DC side where it lists one. */
const support = (series: readonly string[], dc?: { readonly maxInputVoltage: number }) => ({
  estimated: [],
  series: [...series],
  settings: [],
  writes: false,
  ...(dc !== undefined && { ...dc, inputs: [INPUT, INPUT] }),
});

test("an inverter is a device with a DC side or PV series, handed with its inputs' limits", () => {
  const devices = [device(1, "Deye"), device(2, "Meter"), device(3, "Balkon")];

  const capabilities = {
    1: support(["pv.power"], { maxInputVoltage: 800 }),
    2: support(["grid.power"]),
    3: support(["pv.power"]),
  };

  expect(invertersOf(devices, capabilities)).toEqual([
    { id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [INPUT, INPUT] } },
    { id: 3, name: "Balkon" },
  ]);
});
