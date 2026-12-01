// The dashboard's flow lines read live (#985, ADR 34, ADR 21): each line's power is its device's
// live value, signed as ADR 4 signs it; its direction, colour, width, brightness and crossing time
// are the 2D flow's for that power; no value is rest. An inverter that reports the grid carries it
// on its line to the grid, as a meter's does.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- fed values, read in place. */
import { expect, test } from "bun:test";
import type { FlowLine } from "@sunreye/scene";
import { lineFlows } from "./line-flows.ts";

function line(from: number, kind: FlowLine["kind"], device: number): FlowLine {
  return {
    from,
    to: kind === "string" ? 20 : 0,
    kind,
    device,
    current: kind === "string" ? "dc" : "ac",
    points: [
      [0, 0, 0],
      [1, 0, 0],
    ],
  };
}

const LINES = [
  line(18, "string", 1),
  line(20, "inverter", 1),
  line(21, "battery", 2),
  line(22, "wallbox", 3),
  line(23, "meter", 4),
];

/** A plant at 10 kW remembered peak. */
const CEILING = 10_000;

const read = (values: Readonly<Record<string, Readonly<Record<string, number>>>>) =>
  lineFlows(LINES, { values, sceneStrings: { "18": 7 }, ceiling: CEILING });

test("each line runs with its device's power: towards the inverter, the grid, or what it charges", () => {
  const flows = read({
    1: { "pv.string.power[7]": 5000, "inverter.power": 4800 },
    2: { "battery.power": 2000 },
    3: { "ev.charge.power": 3700 },
    4: { "grid.power": -1000 },
  });

  expect(
    Object.fromEntries([...flows].map(([from, flow]) => [from, [flow.way, flow.colour]])),
  ).toEqual({
    18: ["forward", "var(--e-solar)"],
    20: ["forward", "var(--e-solar)"],
    // Charging: power runs from the grid's side into the battery and the car.
    21: ["back", "var(--e-battery)"],
    22: ["back", "var(--e-ev)"],
    // Exporting runs to the grid, in the 2D flow's export colour.
    23: ["forward", "var(--e-export)"],
  });
  // The 2D flow's look: half the remembered peak is its width, brightness and crossing time.
  expect(flows.get(18)).toMatchObject({ width: 3.5, opacity: 0.64, dur: 2.75 });
});

test("discharging and importing run the other way, importing in the grid's import colour", () => {
  const flows = read({ 2: { "battery.power": -800 }, 4: { "grid.power": 1500 } });

  expect([flows.get(21)?.way, flows.get(23)?.way, flows.get(23)?.colour]).toEqual([
    "forward",
    "back",
    "var(--e-import)",
  ]);
});

test("a line without a value, or within half a watt of none, rests", () => {
  const flows = read({ 1: { "pv.string.power[7]": 0.4 }, 2: {} });

  expect([18, 20, 21, 22, 23].map((from) => flows.get(from)?.way)).toEqual([
    "rest",
    "rest",
    "rest",
    "rest",
    "rest",
  ]);
});

test("an inverter that reports the grid carries it to the grid, coloured by import and export", () => {
  const exporting = read({ 1: { "inverter.power": 4800, "grid.power": -2000 } });
  const importing = read({ 1: { "inverter.power": 0, "grid.power": 1500 } });

  expect([exporting.get(20)?.way, exporting.get(20)?.colour]).toEqual([
    "forward",
    "var(--e-export)",
  ]);
  expect([importing.get(20)?.way, importing.get(20)?.colour]).toEqual(["back", "var(--e-import)"]);
  // 2 kW of the peak's 10, as wide as the 2D flow draws it.
  expect(exporting.get(20)?.width).toBe(2.6);
});

test("a string the core maps to no string of its own rests", () => {
  const flows = lineFlows([line(30, "string", 1)], {
    values: { 1: { "pv.string.power[7]": 5000 } },
    sceneStrings: {},
    ceiling: CEILING,
  });

  expect(flows.get(30)?.way).toBe("rest");
});
