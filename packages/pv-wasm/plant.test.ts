// The plant through the engine handle, raw (ADRs 2, 34): micro-inverters attached and wired into a
// circuit, checked, answered in results and saved. `@sunreye/scene` types the same calls.

import { expect, test } from "bun:test";
import { frame, kind, send, wasm } from "./harness.ts";

const MODULE = {
  kind: "module",
  name: "M",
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
};

/** A micro-inverter serving one module whose input takes 13 A, under the module's 13.92 A. */
const MICRO = {
  kind: "microInverter",
  maker: "Maker",
  model: "M1",
  modulesServed: 1,
  inputs: [
    { mpptMinVoltage: 16, mpptMaxVoltage: 60, startVoltage: 22, maxVoltage: 65, maxCurrent: 13 },
  ],
  tracking: "tracked",
  acRating: 800,
  efficiency: 96.5,
  maxOnCircuit: 5,
};

/** A Satteldach with modules 15 to 17 on its south face, micro-inverters 19 and 20 of type 18
 * on them and circuit 21. */
const STEPS = [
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

/** A clear December noon in Berlin. */
const NOON = {
  latitude: 52.52,
  longitude: 13.38,
  unix: 1_797_850_800,
  ghi: 280,
  dni: 650,
  dhi: 60,
  temperature: 5,
};

test("an engine handle attaches micro-inverters, wires a circuit, checks, answers results and saves", () => {
  const engine = wasm.engine_open();

  for (const step of STEPS) {
    expect(kind(send(wasm.engine_apply, engine, JSON.stringify(step)))).toEqual(["ok"]);
  }

  expect(frame(wasm.engine_check(engine)).header).toMatchObject({
    ok: [
      { code: "micro_inverter_over_input_current", ids: [21, 19] },
      { code: "micro_inverter_over_input_current", ids: [21, 20] },
    ],
  });

  const number: unknown = expect.any(Number);
  const power = { id: number, dc: number, ac: number };

  expect(send(wasm.engine_results, engine, JSON.stringify(NOON)).header).toMatchObject({
    ok: {
      strings: [],
      inputs: [],
      inverters: [],
      microInverters: [power, power],
      acCircuits: [{ id: number, power: number }],
    },
  });

  const circuits: unknown = expect.stringContaining('"acCircuits"');

  expect(frame(wasm.engine_save(engine)).header).toMatchObject({ ok: circuits });
  expect(kind(send(wasm.engine_results, engine, '{"latitude":"north"}'))).toEqual(["error"]);
});

test("a clear instant runs the browser's clear sky in place of weather, dark at night", () => {
  const engine = wasm.engine_open();

  for (const step of STEPS) send(wasm.engine_apply, engine, JSON.stringify(step));

  const { latitude, longitude, unix } = NOON;

  const clear = (at: number) =>
    send(
      wasm.engine_results,
      engine,
      JSON.stringify({ latitude, longitude, unix: at, clear: true }),
    ).header;

  const number: unknown = expect.any(Number);
  const lit = { dc: number, ac: number, id: number };
  const dark = { dc: 0, ac: 0, id: number };

  expect(clear(unix)).toMatchObject({ ok: { microInverters: [lit, lit] } });
  expect(clear(unix)).not.toMatchObject({ ok: { microInverters: [dark, dark] } });
  expect(clear(unix + 12 * 3600)).toMatchObject({ ok: { microInverters: [dark, dark] } });
  // Weather and the clear sky together, or neither, is the host's error.
  expect(kind(send(wasm.engine_results, engine, JSON.stringify({ ...NOON, clear: true })))).toEqual(
    ["error"],
  );
  expect(
    kind(send(wasm.engine_results, engine, JSON.stringify({ latitude, longitude, unix }))),
  ).toEqual(["error"]);
});
