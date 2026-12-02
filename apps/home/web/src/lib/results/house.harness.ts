// The page's results' fixtures, in the browser as under bun (#999, #1000): a small plant on the
// page's engine, and a year of one noon a month.
import type {
  Answer,
  Engine,
  Instant,
  Operation,
  Refused,
  YearRun,
} from "../../../../../../packages/scene/index.d.ts";
import { openEngine } from "../../../../../../packages/scene/index.js";
import { MINIATURE_YEAR } from "./miniature-year.ts";

const MODULE = {
  kind: "module",
  name: "AIKO-A440-MAH54Db",
  pmax: 440,
  vmp: 34.38,
  imp: 12.8,
  voc: 40.82,
  isc: 13.92,
  powerCoefficient: -0.26,
  voltageCoefficient: -0.22,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.757,
  bypassDiodes: 3,
} as const;

const INPUT = {
  mpptMinVoltage: 16,
  mpptMaxVoltage: 60,
  startVoltage: 22,
  maxVoltage: 65,
  maxCurrent: 13,
};

const MICRO = {
  kind: "microInverter",
  maker: "Maker",
  model: "M1",
  modulesServed: 1,
  inputs: [INPUT],
  tracking: "tracked",
  acRating: 800,
  efficiency: 96.5,
  maxOnCircuit: 5,
} as const;

export const applied = (engine: Readonly<Engine>, operation: Operation): Answer => {
  const answer: Answer | Refused = engine.apply(operation);

  if ("refused" in answer) throw new Error(answer.refused.code);

  return answer;
};

/** A Satteldach with three modules, the first two on micro-inverters wired into one circuit: the page's engine. */
export function houseOn(exports: Readonly<WebAssembly.Exports>): Engine {
  const engine = openEngine(exports);

  const steps: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
    { op: "addType", type: MODULE },
    { op: "layRow", face: 11, start: [2, 6.5], end: [4.4, 6.5] },
    { op: "addType", type: MICRO },
    { op: "attach", ids: [15, 16], type: 18 },
    { op: "wire", ids: [19, 20], into: "new" },
  ];

  for (const step of steps) applied(engine, step);

  return engine;
}

/** The same Satteldach with its three modules in one string, 18, on input 1 of inverter 8, which
 * has no type: the time slider's production per string. */
export function strungOn(exports: Readonly<WebAssembly.Exports>): Engine {
  const engine = openEngine(exports);

  const steps: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
    { op: "addType", type: MODULE },
    { op: "layRow", face: 11, start: [2, 6.5], end: [4.4, 6.5] },
    { op: "wire", ids: [15, 16, 17], into: "new" },
    { op: "set", ids: [18], property: "device", value: 8 },
    { op: "set", ids: [18], property: "input", value: 1 },
  ];

  for (const step of steps) applied(engine, step);

  return engine;
}

/** One noon a month through 2026, thirty days apart: every month has a sample. */
export const RUN: YearRun = {
  latitude: 52.52,
  longitude: 13.38,
  weather: MINIATURE_YEAR,
  warranty: { firstYear: 98, yearly: 0.5, years: 2 },
};

export const NOON: Instant = {
  latitude: 52.52,
  longitude: 13.38,
  unix: Date.UTC(2026, 5, 21, 11) / 1000,
  ghi: 800,
  dni: 700,
  dhi: 120,
  temperature: 25,
};
