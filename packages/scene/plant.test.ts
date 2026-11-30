// The plant through the typed wrapper (ADR 34, #974): micro-inverters attached, wired into a
// circuit, checked, run under a weather and saved, then the saved document answers the same in
// another engine. The engine's own cases are the crates' tests.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Answer, Engine, Instant, Operation, Refused } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const applied = (engine: Readonly<Engine>, operation: Operation): Answer => {
  const answer: Answer | Refused = engine.apply(operation);

  if ("refused" in answer) throw new Error(answer.refused.code);

  return answer;
};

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

/** One module's input, 0.92 A under the module's short-circuit current. */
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

/** A clear December noon in Berlin. */
const NOON: Instant = {
  latitude: 52.52,
  longitude: 13.38,
  unix: 1_797_850_800,
  ghi: 280,
  dni: 650,
  dhi: 60,
  temperature: 5,
};

/** A Satteldach with three modules on its south face, 15 to 17, the first two attached to
 * micro-inverters 19 and 20 of type 18 and wired into circuit 21. */
function wired(): Engine {
  const engine = openEngine(instance.exports);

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

test("micro-inverters attached and wired into a circuit are checked, run under a weather and saved", () => {
  const engine = wired();
  const { microInverters, acCircuits, strings } = engine.results(NOON);

  // The module's 13.92 A is over each input's 13 A; no string is wired.
  expect(engine.check()).toEqual([
    { code: "micro_inverter_over_input_current", ids: [21, 19], figure: 13.92, limit: 13 },
    { code: "micro_inverter_over_input_current", ids: [21, 20], figure: 13.92, limit: 13 },
  ]);
  expect(strings).toEqual([]);
  expect(microInverters).toHaveLength(2);
  expect(microInverters.every(({ dc, ac }) => ac > 0 && ac < dc)).toBe(true);
  expect(acCircuits).toEqual([microInverters.reduce((sum, { ac }) => sum + ac, 0)]);

  const document = engine.save();
  const loaded = openEngine(instance.exports);

  if (document instanceof Object) throw new TypeError(document.refused.code);

  expect(document).toContain('"acCircuits"');
  loaded.load(document);

  expect(loaded.results(NOON)).toEqual(engine.results(NOON));
  expect(loaded.check()).toEqual(engine.check());
});
