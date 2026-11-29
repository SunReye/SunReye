/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// Balconies in the model the editor draws (#947, ADR 35 *Look*): slab and railing one clay solid
// that casts a shadow, red for a refusal like every mesh.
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

test("a balcony is drawn as one clay solid that casts a shadow, and red in a refusal", () => {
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
        object: { kind: "balcony" },
        place: { part: 2, edge: 8, offset: 2 },
      }),
    ),
  );

  const solid = model.solids.get(13);
  const materials = solid === undefined || !Array.isArray(solid.material) ? [] : solid.material;

  const colours = (solid?.geometry.groups ?? []).map(({ materialIndex = -1 }) =>
    hex(materials[materialIndex]),
  );

  expect(colours).toEqual([TONE.clay]);
  expect(solid?.castShadow).toBe(true);

  model.paint([13]);

  expect(hex(Array.isArray(solid?.material) ? undefined : solid?.material)).toBe(0xef4444);
});
