/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
// Weather on the drawn model (ADR 23 *Scene weather*): wet roofs darken, lying snow whitens roofs
// and ground surfaces, and snow-covered modules draw white.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { Color, MeshStandardMaterial } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { DRY } from "../../../../../../packages/builder/src/scene/weather.ts";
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

function built(...operations: readonly Operation[]): Model {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of operations) model.show(done(engine.apply(operation)));

  return model;
}

const roofMaterial = (model: Model): MeshStandardMaterial => {
  const solid = model.solids.get(11);

  if (solid === undefined || !(solid.material instanceof MeshStandardMaterial)) {
    throw new TypeError("roof face 11 has no standard material");
  }

  return solid.material;
};

test("wet weather darkens a tinted roof and lying snow whitens it, then dry weather restores it", () => {
  const model = built(ROOF, { op: "set", ids: [2], property: "roofColour", value: "#9a3b1f" });
  const dryHex = roofMaterial(model).color.getHex();
  const dryRoughness = roofMaterial(model).roughness;

  model.weather({ ...DRY, wet: 1 });
  expect(roofMaterial(model).color.getHex()).not.toBe(dryHex);
  expect(roofMaterial(model).roughness).toBeLessThan(dryRoughness);

  model.weather({ ...DRY, snow: true });
  expect(roofMaterial(model).color.getHex()).toBe(0xf4f6f9);

  model.weather(DRY);
  expect(roofMaterial(model).color.getHex()).toBe(dryHex);
  expect(roofMaterial(model).roughness).toBeCloseTo(dryRoughness, 5);
});

test("snow-covered modules draw white and return to their live colour once clear", () => {
  const model = built(ROOF, TYPED, row([2, 6.5], [4.4, 6.5]));
  const color = new Color();

  model.modules.mesh.getColorAt(0, color);
  const clearHex = color.getHex();

  model.weather({ ...DRY, snow: true, covered: true });
  model.modules.mesh.getColorAt(0, color);
  expect(color.getHex()).toBe(0xf4f6f9);

  model.weather(DRY);
  model.modules.mesh.getColorAt(0, color);
  expect(color.getHex()).toBe(clearHex);
});
