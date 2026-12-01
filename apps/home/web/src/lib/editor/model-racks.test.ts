/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// A rack field's and a railing row's modules drawn through the WASM engine (ADR 35, #993): each an
// instance of the one module draw, a rack's tilted 15° off its level roof, a railing's upright.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { Matrix4, Vector3 } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { balconied } from "./balconies.harness.ts";
import { DATASHEET } from "./modules.harness.ts";
import { flat, racked } from "./racks.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn `document` and the operations `more` after it. */
function drawn(document: string, ...more: readonly Operation[]): Model {
  const engine = openEngine(instance.exports);
  const model = new Model();
  const loaded = engine.load(document);

  if ("refused" in loaded) throw new TypeError(loaded.refused.code);

  model.show(loaded);

  for (const operation of more) model.show(done(engine.apply(operation)));

  return model;
}

/** Where the corner `[across, up]` of instance `index`'s module lies. */
function cornerOf(model: Model, index: number, [across, up]: readonly [number, number]): Vector3 {
  const matrix = new Matrix4();

  model.modules.mesh.getMatrixAt(index, matrix);

  return new Vector3(across, up, 0).applyMatrix4(matrix);
}

test("a rack field's modules are instances of the one draw, each tilted 15° off the level roof", () => {
  const model = drawn(racked());

  expect(model.modules.mesh.count).toBe(8);

  const [low, high] = [cornerOf(model, 0, [0, 0]), cornerOf(model, 0, [0, 1])];

  // Its 1.757 m side runs up a slope of 15°.
  expect(high.y - low.y).toBeCloseTo(1.757 * Math.sin((15 * Math.PI) / 180), 3);
});

test("a railing row's modules are instances of the one draw, standing upright", () => {
  const small = {
    op: "addType",
    type: { kind: "module", ...DATASHEET, width: 0.4, height: 0.8 },
  } as const;

  const model = drawn(balconied(small), { op: "fillFace", face: 13, side: "front" });

  expect(model.modules.mesh.count).toBe(7);

  const [low, high] = [cornerOf(model, 0, [0, 0]), cornerOf(model, 0, [0, 1])];

  expect(high.y - low.y).toBeCloseTo(0.8, 3);
});

test("a roof without a rack field draws no module", () => {
  expect(drawn(flat()).modules.mesh.count).toBe(0);
});
