/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// The model's opacity over the aerial image (ADR 33): below 1 every mesh the model draws is
// see-through at that opacity and writes no depth, its shadows are the same, and at 1 it is as it
// was, a roof view's faded faces included.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { Material, Mesh, type Object3D } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A model that has drawn a roof with two modules, 15 and 16, and its engine. */
function laid() {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED, row([2, 6.5], [3.5, 6.5])])
    model.show(done(engine.apply(operation)));

  return { engine, model };
}

const isMaterial = (value: unknown): value is Material => value instanceof Material;

/** Every material the model's group draws with. */
function drawn(model: Model): Material[] {
  const found = new Set<Material>();

  model.group.traverse((object: Object3D) => {
    if (!(object instanceof Mesh)) return;

    const material: unknown = object.material;

    for (const one of Array.isArray(material) ? material : [material])
      if (isMaterial(one)) found.add(one);
  });

  return [...found];
}

test("below full opacity every drawn mesh, the modules' and the trim's too, is see-through at it", () => {
  const { model } = laid();

  expect(model.solids.size).toBeGreaterThan(0);
  expect(model.modules.mesh.count).toBe(2);

  model.fade(0.5);

  const materials = drawn(model);

  expect(materials.length).toBeGreaterThan(2);

  for (const material of materials) {
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBe(0.5);
    expect(material.depthWrite).toBe(false);
  }
});

test("a mesh drawn after the fade is drawn in it, and the model's shadows are unchanged", () => {
  const { engine, model } = laid();

  model.fade(0.4);
  model.show(done(engine.apply({ op: "delete", ids: [16] })));
  model.paint([15]);

  for (const material of drawn(model)) expect(material.opacity).toBe(0.4);

  for (const solid of model.solids.values()) expect(solid.castShadow).toBe(true);
});

test("back at full opacity the model is as it was", () => {
  const { model } = laid();

  const before = drawn(model).map((m) => [m.transparent, m.opacity, m.depthWrite]);

  model.fade(0.3);
  model.fade(1);

  expect(drawn(model).map((m) => [m.transparent, m.opacity, m.depthWrite])).toEqual(before);
});

test("a roof view's faded faces are half as opaque as the fade makes the rest", () => {
  const { model } = laid();

  model.fade(0.5);
  model.paint([], 11);

  const opacities = drawn(model).map((m) => m.opacity);

  expect(Math.min(...opacities)).toBe(0.25);
  expect(Math.max(...opacities)).toBe(0.5);
});
