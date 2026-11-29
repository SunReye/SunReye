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
