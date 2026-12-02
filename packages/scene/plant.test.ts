// The plant through the typed wrapper (ADR 34, #974): micro-inverters attached, wired into a
// circuit, checked, run under a weather and saved, then the saved document answers the same in
// another engine. The engine's own cases are the crates' tests.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import { expect, test } from "bun:test";
import type {
  Answer,
  Engine,
  Instant,
  Neighbour,
  Operation,
  Refused,
  YearResults,
  YearRun,
} from "./index.d.ts";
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
  expect(microInverters.map(({ id }) => id)).toEqual([19, 20]);
  expect(acCircuits).toEqual([
    { id: 21, power: microInverters.reduce((sum, { ac }) => sum + ac, 0) },
  ]);

  const document = engine.save();
  const loaded = openEngine(instance.exports);

  if (document instanceof Object) throw new TypeError(document.refused.code);

  expect(document).toContain('"acCircuits"');
  loaded.load(document);

  expect(loaded.results(NOON)).toEqual(engine.results(NOON));
  expect(loaded.check()).toEqual(engine.check());
});

test("a module on a balcony's railing is a vertical plane the pv crate runs under a weather (#992)", () => {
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
    { op: "addType", type: { ...MODULE, width: 0.4, height: 0.8 } },
    { op: "add", object: { kind: "balcony" }, place: { part: 2, edge: 8, offset: 2 } },
    { op: "addType", type: MICRO },
    // The module type is 13, 0.4 m by 0.8 m, the balcony 14, the micro-inverter type 15; the
    // field is 16 and its first module 17.
    { op: "fillFace", face: 14, side: "front", orientation: "portrait" },
  ];

  for (const step of steps) applied(engine, step);

  const attached = applied(engine, { op: "attach", ids: [17], type: 15 });

  applied(engine, { op: "wire", ids: attached.created, into: "new" });

  const [micro] = engine.results(NOON).microInverters;

  // Facing south at a low December sun: the vertical plane takes light.
  expect(micro?.dc).toBeGreaterThan(0);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  expect(document).toContain(
    '"carrier":{"kind":"balconyRailing","part":2,"balcony":14,"side":"front"}',
  );
});

/** Four clear hours of a December noon in Berlin, an hour apart. */
const WINTER: YearRun = {
  latitude: 52.52,
  longitude: 13.38,
  weather: {
    start: 1_797_843_600,
    step: 3600,
    ghi: [180, 260, 280, 250],
    dni: [500, 620, 650, 600],
    dhi: [50, 58, 60, 56],
    temperature: [3, 4, 5, 5],
  },
};

/** A wall 9 m tall and 10 m long 3 m south of the house, a neighbour's face. */
const neighbour = (shown: Neighbour["shown"]): Neighbour => ({
  id: "DEHE0001",
  faces: [
    [
      [0, 0, 11],
      [10, 0, 11],
      [10, 9, 11],
      [0, 9, 11],
    ],
  ],
  shown,
});

test("a year's run answers each micro-inverter and circuit by id, and a neighbour shades it until deleted", () => {
  const engine = wired();

  const ran = (): YearResults => {
    const results = engine.year(WINTER);

    if ("refused" in results) throw new Error(results.refused.code);

    return results;
  };

  const open = ran();

  expect(open.microInverters.map(({ id }) => id)).toEqual([19, 20]);
  expect(open.acCircuits.map(({ id }) => id)).toEqual([21]);
  expect(open.acCircuits[0]?.energy.total).toBeGreaterThan(0);
  expect(open.modules.map(({ id }) => id)).toEqual([15, 16, 17]);
  // The micro-inverters' modules lose to their inverters' curves; the unwired ones deliver nothing.
  const producing = open.modules.filter(({ energy }) => energy > 0);

  expect(producing.length).toBeGreaterThan(0);
  expect(producing.every(({ losses }) => (losses.inverter ?? 0) > 0)).toBe(true);

  engine.surround([neighbour("hidden")]);

  const behind = ran();

  expect(behind.traced).toBe(true);
  expect(behind.acCircuits[0]?.energy.total).toBeLessThan(open.acCircuits[0]?.energy.total ?? 0);

  engine.surround([neighbour("deleted")]);

  expect(ran().acCircuits).toEqual(open.acCircuits);
  expect(engine.year({ ...WINTER, soiling: 100 })).toEqual({
    refused: { code: "invalid_number", ids: [] },
  });
});

test("a year's parts, each run by an engine of its own as a Worker's, merge to the year (#999)", () => {
  const run = { ...WINTER, warranty: { firstYear: 98, yearly: 0.5, years: 3 } };
  const text = JSON.stringify(run);

  const part = (months: readonly number[]) => {
    const found = wired().yearPart(text, months);

    if ("refused" in found) throw new Error(found.refused.code);

    return found;
  };

  const parts = [part([0, 1, 2, 3, 4, 5]), part([6, 7, 8, 9, 10, 11])];

  expect(parts.map(({ months }) => months)).toEqual([
    [0, 1, 2, 3, 4, 5],
    [6, 7, 8, 9, 10, 11],
  ]);
  expect(wired().mergeYears(parts, run.warranty)).toEqual(wired().year(run));
  expect(wired().yearPart(text, [12])).toEqual({ refused: { code: "invalid_number", ids: [] } });
  expect(wired().mergeYears([])).toEqual({ refused: { code: "invalid_number", ids: [] } });
});

test("each roof face's irradiance map crosses under its id, its values a Float32Array", () => {
  const engine = wired();
  const { latitude, longitude, weather } = WINTER;

  const found = engine.maps({ latitude, longitude, weather });

  if ("refused" in found) throw new Error(found.refused.code);

  expect(found.faces.map(({ id }) => id)).toEqual([11, 12]);

  for (const { values, columns, rows } of found.faces) {
    expect(values).toBeInstanceOf(Float32Array);
    expect(values.length).toBe(columns * rows);
  }

  // The south face lies in the winter noon's sun. 10.6 m from verge to verge takes 22 samples,
  // the last one's middle past the verge: empty, NaN.
  const south = [...(found.faces[0]?.values ?? [])];
  const on = south.filter((value) => !Number.isNaN(value));

  expect(on.length).toBeGreaterThan(200);
  expect(on.length).toBeLessThan(south.length);
  expect(on.every((value) => value > 0)).toBe(true);
  expect(engine.maps({ latitude, longitude, weather, horizon: [[-180, 3]] })).toEqual({
    refused: { code: "invalid_number", ids: [] },
  });
});

test("what an engine kept spares a fresh engine on the same scene its run and its trace (#999)", () => {
  const [first, second] = [wired(), wired()];
  const [year, kept] = [first.year(WINTER), first.kept()];

  expect(kept.table.length + kept.years.length).toBeGreaterThan(0);
  expect(second.keep(kept)).toBe(true);
  expect(second.year(WINTER)).toEqual({ ...year, traced: false });
  expect(wired().keep({ table: new Uint8Array([1]), years: new Uint8Array() })).toBe(false);
});
