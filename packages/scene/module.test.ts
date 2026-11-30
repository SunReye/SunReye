// Modules through the typed wrapper (ADR 34): a type added, a row laid, its places read, the roof
// kept free, and the document saved and loaded. The engine's own cases are the crate's tests.

/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Answer, Datasheet, Engine, Operation, Refused } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const DATASHEET: Datasheet = {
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

/** A Satteldach 10 m by 8 m: its south face is 11. */
const ROOF: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 7,
};

const taken = (result: Answer | Refused): Answer => {
  if ("refused" in result) throw new Error(result.refused.code);

  return result;
};

const applied = (engine: Readonly<Engine>, operation: Operation): Answer =>
  taken(engine.apply(operation));

test("a row laid reads as places, keeps the roof free and saves and loads as version 1", () => {
  const engine = openEngine(instance.exports);

  applied(engine, ROOF);
  applied(engine, { op: "addType", type: { kind: "module", ...DATASHEET } });

  const row = applied(engine, {
    op: "layRow",
    face: 11,
    start: [2, 6.5],
    end: [3.5, 6.5],
    orientation: "portrait",
  });

  expect(row.created).toEqual([14, 15, 16]);
  expect(row.changed.meshes.has(15)).toBe(false);
  expect(row.changed.derived.get(15)).toMatchObject({
    kind: "module",
    field: 14,
    at: [1.73, 1.95],
    across: [1.134, 0, 0],
    needsNewPlace: false,
  });
  expect(engine.pick({ origin: [2, 20, 6.5], direction: [0, -1, 0] })).toMatchObject({
    id: 15,
    kind: "module",
    field: 14,
  });

  const kept = engine.keptFree(11);

  expect("refused" in kept ? [] : kept.length).toBeGreaterThan(0);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  expect(document).toStartWith('{"version":1,');

  const loaded = openEngine(instance.exports);

  taken(loaded.load(document));
  expect(loaded.save()).toBe(document);
  expect(engine.apply({ op: "delete", ids: [13] })).toEqual({
    refused: { code: "type_in_use", ids: [14] },
  });
});

test("a landing is where a tap would lay its module, and why it would not fit, editing nothing", () => {
  const engine = openEngine(instance.exports);

  applied(engine, ROOF);
  applied(engine, { op: "addType", type: { kind: "module", ...DATASHEET } });

  const before = engine.save();

  expect(engine.landing({ face: 11, at: [5, 6.5] })).toMatchObject({
    across: [1.134, 0, 0],
  });
  expect(engine.landing({ face: 11, at: [5, 6.5] })).not.toHaveProperty("refused");
  expect(engine.save()).toBe(before);

  applied(engine, { op: "layRow", face: 11, start: [5, 6.5], end: [5, 6.5] });

  expect(engine.landing({ face: 11, at: [5.5, 6.5] })).toMatchObject({
    refused: { code: "overlapping_module", ids: [15] },
  });
  expect(engine.landing({ face: 2, at: [5, 6.5] })).toEqual({
    refused: { code: "wrong_kind", ids: [2] },
  });
});
