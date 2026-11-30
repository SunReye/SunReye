/// <reference types="bun" />
// The plant's inverters as the editor's Strings level wires strings to them (ADR 34, #959): each
// device the capabilities document gives a DC side or PV series, with the limits of its inputs.
import { expect, test } from "bun:test";
import { invertersOf, plantOf } from "./inverters.ts";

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

test("the plant's devices are handed with the kinds of equipment each is, in their order", () => {
  const devices = [device(1, "Deye"), device(2, "Meter"), device(3, "Balkon"), device(4, "Neu")];

  const capabilities = {
    1: support(["pv.power"], { maxInputVoltage: 800 }),
    2: support(["grid.power"]),
    3: support(["pv.power"]),
  };

  expect(plantOf(devices, capabilities)).toEqual([
    { id: 1, name: "Deye", kinds: ["inverter"] },
    { id: 2, name: "Meter", kinds: ["meter"] },
    { id: 3, name: "Balkon", kinds: ["inverter"] },
    { id: 4, name: "Neu", kinds: [] },
  ]);
});

test("a device is a battery where it reports one, a meter where only it measures the grid, a wallbox for an EVCC loadpoint", () => {
  const devices = [
    device(1, "Hybrid"),
    device(2, "Zähler"),
    { ...device(3, "Garage"), profile: "evcc" },
    device(4, "Speicher"),
  ];

  const capabilities = {
    1: support(["pv.power", "battery.power", "battery.soc", "grid.power"], {
      maxInputVoltage: 800,
    }),
    2: support(["grid.power", "grid.energy.imported.total"]),
    3: support(["ev.charge.power"]),
    4: support(["battery.power"]),
  };

  expect(plantOf(devices, capabilities).map(({ kinds }) => kinds)).toEqual([
    ["inverter", "battery"],
    ["meter"],
    ["wallbox"],
    ["battery"],
  ]);
});
