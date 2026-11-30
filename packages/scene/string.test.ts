// Strings through the typed wrapper (ADR 34): added, set, read, listed and saved with the
// document's key; an inverter's inputs from its type or the profile limits handed. The engine's
// own cases are the crate's tests.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Answer, Engine, Operation, Refused } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const taken = (result: Answer | Refused): Answer => {
  if ("refused" in result) throw new Error(result.refused.code);

  return result;
};

const applied = (engine: Readonly<Engine>, operation: Operation): Answer =>
  taken(engine.apply(operation));

const INPUT = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

test("a string added is set, read, listed and saved with the document's key", () => {
  const engine = openEngine(instance.exports);

  taken(engine.load(JSON.stringify({ version: 1, nextId: 1, key: "k", scene: { buildings: [] } })));

  const id = applied(engine, { op: "addString", name: "Süd" }).created[0] ?? 0;

  applied(engine, { op: "set", ids: [id], property: "input", value: 2 });

  const read = engine.read([id]);

  expect("refused" in read ? undefined : read.derived.get(id)).toEqual({
    kind: "string",
    name: "Süd",
    input: 2,
    loss: 0,
    modules: [],
  });
  expect(engine.elements()).toEqual([{ id, kind: "string", building: id, name: "Süd" }]);
  expect(engine.save()).toContain('"key":"k"');
});

test("an inverter's inputs come from its type, else from the profile limits handed", () => {
  const engine = openEngine(instance.exports);

  const typed = {
    maker: "Deye",
    model: "SUN-10K",
    maxInputVoltage: 1000,
    acRating: 10_000,
    efficiency: 97.6,
    inputs: [INPUT, INPUT],
  };

  taken(
    engine.load(
      JSON.stringify({
        version: 1,
        nextId: 1,
        scene: { buildings: [], inverterTypes: { "7": typed } },
      }),
    ),
  );
  engine.hand({ 8: { maxInputVoltage: 500, inputs: [INPUT, INPUT, INPUT] } });

  expect([engine.inputs(7), engine.inputs(8), engine.inputs(9)]).toEqual([2, 3, null]);
  expect(engine.save()).not.toContain("500");
});

const DATASHEET = {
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
};

/** A Satteldach whose south face is 11, with field 14 of modules 15 to 17 on it. */
function laid(): Engine {
  const engine = openEngine(instance.exports);

  applied(engine, {
    op: "placeRoof",
    roof: "satteldach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });
  applied(engine, { op: "addType", type: { kind: "module", ...DATASHEET } });
  applied(engine, { op: "layRow", face: 11, start: [2, 6.5], end: [4.4, 6.5] });

  return engine;
}

const modulesOf = (engine: Readonly<Engine>, id: number): readonly number[] | undefined => {
  const read = engine.read([id]);
  const value = "refused" in read ? undefined : read.derived.get(id);

  return value?.kind === "string" ? value.modules : undefined;
};

test("modules are wired into a new string the answer names, in order, and unwired again", () => {
  const engine = laid();
  const answer = applied(engine, { op: "wire", ids: [16, 15], into: "new" });
  const [string = 0] = answer.created;

  expect(modulesOf(engine, string)).toEqual([16, 15]);
  expect(answer.changed.derived.get(15)).toMatchObject({ kind: "module", string });

  applied(engine, { op: "wire", ids: [17], into: string });
  applied(engine, { op: "unwire", ids: [16] });

  expect(modulesOf(engine, string)).toEqual([15, 17]);
});

test("auto-stringing wires a face's unwired modules to the free inputs of the limits handed", () => {
  const engine = laid();

  // A window up to 80 V takes two of the module in series.
  engine.hand({ 8: { maxInputVoltage: 1000, inputs: [{ ...INPUT, maxVoltage: 80 }] } });

  const answer = applied(engine, { op: "autoString", face: 11 });
  const [string = 0] = answer.created;

  expect(modulesOf(engine, string)).toEqual([15, 16]);
  expect(answer.warnings).toEqual([{ code: "no_equal_cut", ids: [17] }]);
  expect(engine.apply({ op: "autoString", face: 12 })).toEqual({
    refused: { code: "no_unwired_module", ids: [12] },
  });
});

test("the check tells the strings over the limits handed, with the figure and the limit", () => {
  const engine = laid();

  applied(engine, { op: "wire", ids: [15, 16, 17], into: "new" });

  const [string = 0] = engine.elements().flatMap(({ id, kind }) => (kind === "string" ? [id] : []));

  expect(engine.check()).toEqual([{ code: "on_no_input", ids: [string] }]);

  applied(engine, { op: "set", ids: [string], property: "device", value: 8 });
  applied(engine, { op: "set", ids: [string], property: "input", value: 1 });
  // 3 × 43.96314 V = 131.88942 V open at −10 °C, over 125 V.
  engine.hand({ 8: { maxInputVoltage: 125, inputs: [] } });

  const [found, ...more] = engine.check();

  expect(more).toEqual([]);
  expect(found).toMatchObject({
    code: "over_maximum_voltage",
    ids: [string],
    device: 8,
    input: 1,
    limit: 125,
  });
  expect(found?.figure).toBeCloseTo(131.889_42, 6);
});
