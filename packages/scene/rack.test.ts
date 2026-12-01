// Rack fields and railing rows through the typed wrapper (ADR 35 *Racks*, #993): a rack field
// added on a level roof, wired whole by auto-stringing and saved, then the saved document reads the
// same in another engine; a railing side filled and its modules strung at the plane they hang in.
// The engine's own cases are the crate's tests.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Answer, Datasheet, Engine, Operation, Refused } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const applied = (engine: Readonly<Engine>, operation: Operation): Answer => {
  const answer: Answer | Refused = engine.apply(operation);

  if ("refused" in answer) throw new Error(answer.refused.code);

  return answer;
};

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

/** The string `id` as the engine reads it. */
function stringOf(engine: Readonly<Engine>, id: number) {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  if (value?.kind !== "string") throw new TypeError(`${id} is no string`);

  return value;
}

/** The document `engine` saves. */
function saved(engine: Readonly<Engine>): string {
  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

test("a rack field is added, wired whole and saved, and the saved document reads the same", () => {
  const engine = openEngine(instance.exports);

  // A Flachdach: building 1, part 2, its level face 11; the module type is 12, the rack field 13
  // and its eight modules 14 to 21.
  applied(engine, {
    op: "placeRoof",
    roof: "flachdach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });
  applied(engine, { op: "addType", type: { kind: "module", ...DATASHEET } });

  const added = applied(engine, {
    op: "add",
    object: { kind: "rackField" },
    place: { part: 2, face: 11, centre: [5, 4] },
  });

  expect(added.created).toEqual([13, 14, 15, 16, 17, 18, 19, 20, 21]);

  const wired = applied(engine, { op: "autoString", face: 13 });

  const [string] = wired.created;

  if (string === undefined) throw new TypeError("no string was made");

  expect(stringOf(engine, string)).toMatchObject({ moduleType: 12 });
  expect(stringOf(engine, string).modules).toHaveLength(8);

  const document = saved(engine);
  const loaded = openEngine(instance.exports);

  loaded.load(document);

  expect(saved(loaded)).toBe(document);
  expect(stringOf(loaded, string)).toEqual(stringOf(engine, string));
  expect(loaded.check()).toEqual(engine.check());
});

test("a railing side is filled with one row whose modules are wired and save with it", () => {
  const engine = openEngine(instance.exports);

  // A balcony, 13, on the south wall; the module type is 14, 0.4 m by 0.8 m.
  applied(engine, {
    op: "placeRoof",
    roof: "satteldach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });
  applied(engine, {
    op: "add",
    object: { kind: "balcony" },
    place: { part: 2, edge: 8, offset: 2 },
  });
  applied(engine, {
    op: "addType",
    type: { kind: "module", ...DATASHEET, width: 0.4, height: 0.8 },
  });

  const filled = applied(engine, { op: "fillFace", face: 13, side: "front" });

  // The field, then seven modules along 3 m.
  expect(filled.created).toHaveLength(8);

  const wired = applied(engine, { op: "wire", ids: filled.created.slice(1), into: "new" });
  const [string] = wired.created;

  if (string === undefined) throw new TypeError("no string was made");

  expect(stringOf(engine, string)).toMatchObject({ moduleType: 14 });
  expect(stringOf(engine, string).modules).toHaveLength(7);
  expect(saved(engine)).toContain('"carrier":{"kind":"balconyRailing"');

  const loaded = openEngine(instance.exports);

  loaded.load(saved(engine));

  expect(stringOf(loaded, string)).toEqual(stringOf(engine, string));
});

test("a rack field that no longer fits its face is named by unplaced, which a Save is refused for", () => {
  const engine = openEngine(instance.exports);

  applied(engine, {
    op: "placeRoof",
    roof: "flachdach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });
  applied(engine, { op: "addType", type: { kind: "module", ...DATASHEET } });
  applied(engine, {
    op: "add",
    object: { kind: "rackField" },
    place: { part: 2, face: 11, centre: [5, 4] },
  });

  expect(engine.unplaced()).toEqual([]);

  // The face's setback made wider than the field leaves free: the rack field is named, not its
  // modules.
  applied(engine, { op: "set", ids: [11], property: "setback", value: 2.5 });

  expect(engine.unplaced()).toEqual([13]);
});
