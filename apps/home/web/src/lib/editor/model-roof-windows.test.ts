/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Roof windows and existing PV in the model the editor draws (#949, ADR 35): a window's frame in
// clay round dark glass, existing PV as one dark field; in the roof view each shows whole with
// its face and at half opacity on another.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { MeshStandardMaterial, type Material } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { TONE } from "../../../../../../packages/builder/src/scene/materials.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** A gabled house whose south roof face is element 11, its north 12. */
const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

const GLASS = 0x151b22;
const FIELD = 0x0d1218;

/** A window and existing PV side by side on the south face: elements 13 and 14. */
const WINDOW: Operation = { op: "add", object: { kind: "roofWindow" }, place: { on: 11 } };

const FIELDS: Operation = {
  op: "add",
  object: { kind: "existingPv", width: 2, length: 2 },
  place: { part: 2, face: 11, centre: [-3, 2] },
};

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn the house, a window and existing PV. */
function drawn(): Model {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [HOUSE, WINDOW, FIELDS]) model.show(done(engine.apply(operation)));

  return model;
}

const hex = (material: Material | undefined): number =>
  material instanceof MeshStandardMaterial ? material.color.getHex() : -1;

/** The colour each run of the solid of `id` is drawn in. */
function coloursOf(model: Model, id: number): number[] {
  const solid = model.solids.get(id);
  const materials = solid === undefined || !Array.isArray(solid.material) ? [] : solid.material;

  return (solid?.geometry.groups ?? []).map(({ materialIndex = -1 }) =>
    hex(materials[materialIndex]),
  );
}

function opacityOf(model: Model, id: number): number {
  const material = model.solids.get(id)?.material;
  const one = Array.isArray(material) ? material[0] : material;

  return one?.transparent === true ? one.opacity : 1;
}

test("a window is drawn as a clay frame round dark glass and existing PV as one dark field", () => {
  const model = drawn();

  expect(coloursOf(model, 13)).toEqual([TONE.clay, GLASS]);
  expect(coloursOf(model, 14)).toEqual([FIELD]);
});

test("in the roof view a window and existing PV on the viewed face show whole, on another at half", () => {
  const model = drawn();

  model.paint([], 11);
  expect([opacityOf(model, 13), opacityOf(model, 14)]).toEqual([1, 1]);

  model.paint([], 12);
  expect([opacityOf(model, 13), opacityOf(model, 14)]).toEqual([0.5, 0.5]);

  model.paint([]);
  expect([opacityOf(model, 13), opacityOf(model, 14)]).toEqual([1, 1]);
});
