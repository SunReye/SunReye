/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and the engine's answers, read in place. */
// What lies on the ground in the model the editor draws (#951, ADR 35 *Look*): each ground
// surface flat in its finish's grey, a step apart from the floor and the others, a later one
// over an earlier one.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { MeshStandardMaterial } from "three";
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

const surface = (finish: "lawn" | "paving" | "driveway" | "gravel" | "path"): Operation => ({
  op: "add",
  object: { kind: "groundSurface", finish },
  place: { ground: [0, 0] },
});

/** The colour of each run of the solid `id` in `model`. */
function colours(model: Model, id: number): number[] {
  const solid = model.solids.get(id);
  const materials = solid === undefined || !Array.isArray(solid.material) ? [] : solid.material;

  return (solid?.geometry.groups ?? []).map(({ materialIndex = -1 }) => {
    const material = materials[materialIndex];

    return material instanceof MeshStandardMaterial ? material.color.getHex() : -1;
  });
}

test("each ground surface is drawn in its own grey, apart from the floor's and the others'", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();
  const finishes = ["lawn", "paving", "driveway", "gravel", "path"] as const;

  for (const finish of finishes) model.show(done(engine.apply(surface(finish))));

  const greys = finishes.map((_, at) => colours(model, at + 1)[0]);

  expect(new Set([...greys, TONE.floor]).size).toBe(finishes.length + 1);
  expect(model.solids.get(1)?.castShadow).toBe(false);
});

test("a later ground surface is drawn over an earlier one, and an earlier one gone moves it down", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(surface("lawn"))));
  model.show(done(engine.apply(surface("path"))));

  const [lawn, path] = [1, 2].map((id) => model.solids.get(id)?.position.y ?? Number.NaN);

  expect(path).toBeGreaterThan(lawn ?? Number.NaN);

  model.show(done(engine.apply({ op: "delete", ids: [1] })));

  expect(model.solids.get(2)?.position.y).toBe(lawn);
});

test("a car place is drawn flat in its own grey and casts no shadow", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  model.show(done(engine.apply(surface("driveway"))));
  model.show(
    done(engine.apply({ op: "add", object: { kind: "carPlace" }, place: { ground: [0, 0] } })),
  );

  const [grey] = colours(model, 2);

  expect(grey).not.toBe(colours(model, 1)[0]);
  expect(grey).not.toBe(TONE.floor);
  expect(model.solids.get(2)?.castShadow).toBe(false);
});
