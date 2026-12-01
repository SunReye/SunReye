/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Equipment objects in the model the editor draws (#977, ADR 34): an inverter one metal-grey solid
// off its wall that casts a shadow, red for a refusal like every mesh.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { MeshStandardMaterial, type Material } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { TONE } from "../../../../../../packages/builder/src/scene/materials.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

const hex = (material: Material | undefined): number =>
  material instanceof MeshStandardMaterial ? material.color.getHex() : -1;

test("an inverter is drawn as one metal-grey solid that casts a shadow, and red in a refusal", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(
    done(
      engine.apply({
        op: "placeRoof",
        roof: "satteldach",
        corner: [-5, -4],
        width: 10,
        depth: 8,
        eaveHeight: 3,
        top: 6,
      }),
    ),
  );
  model.show(
    done(
      engine.apply({
        op: "add",
        object: { kind: "equipment", equipment: "inverter", device: 7 },
        place: { part: 2, edge: 8, offset: 2 },
      }),
    ),
  );

  const solid = model.solids.get(13);
  const materials = solid === undefined || !Array.isArray(solid.material) ? [] : solid.material;

  const colours = (solid?.geometry.groups ?? []).map(({ materialIndex = -1 }) =>
    hex(materials[materialIndex]),
  );

  expect(colours).toEqual([TONE.metal]);
  expect(solid?.castShadow).toBe(true);

  model.paint([13]);

  expect(hex(Array.isArray(solid?.material) ? undefined : solid?.material)).toBe(0xef4444);
});

test("an inverter whose device is gone is not drawn, whether its mesh was there or comes later", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(
    done(
      engine.apply({
        op: "placeRoof",
        roof: "satteldach",
        corner: [-5, -4],
        width: 10,
        depth: 8,
        eaveHeight: 3,
        top: 6,
      }),
    ),
  );
  model.show(
    done(
      engine.apply({
        op: "add",
        object: { kind: "equipment", equipment: "inverter", device: 7 },
        place: { part: 2, edge: 8, offset: 2 },
      }),
    ),
  );

  expect(model.solids.get(13)?.visible).toBe(true);

  model.paint([], undefined, [13]);

  expect(model.solids.get(13)?.visible).toBe(false);
  // The roof and walls stay.
  expect([...model.solids].every(([id, solid]) => id === 13 || solid.visible)).toBe(true);

  // A move draws a mesh anew: still hidden.
  model.show(done(engine.apply({ op: "move", ids: [13], offset: [1, 0] })));

  expect(model.solids.get(13)?.visible).toBe(false);

  model.paint([], undefined, []);

  expect(model.solids.get(13)?.visible).toBe(true);
});
