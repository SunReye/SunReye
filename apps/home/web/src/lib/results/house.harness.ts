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
export function house(exports: Readonly<WebAssembly.Exports>): Engine {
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

/** One noon a month through 2026, thirty days apart: every month has a sample. */
export const RUN: YearRun = {
  latitude: 52.52,
  longitude: 13.38,
  weather: {
    start: Date.UTC(2026, 0, 15, 11) / 1000,
    step: 30 * 86_400,
    ghi: [180, 300, 450, 600, 700, 750, 720, 640, 500, 350, 220, 160],
    dni: [500, 550, 600, 650, 700, 720, 700, 660, 600, 540, 480, 450],
    dhi: [50, 70, 90, 110, 120, 130, 125, 115, 100, 80, 60, 45],
    temperature: [2, 4, 8, 12, 17, 20, 22, 21, 16, 11, 6, 3],
  },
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
