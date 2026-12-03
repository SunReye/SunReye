// The default sedan's occlusion bake ships with SunReye (ADR 35 *Cars*, #1050): found under the
// default body's hash with no upload and no request to the core, and drawn on the dashboard's
// default car, its patch on the ground and its own darkening.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
import { expect, test } from "vitest";
import { openEngine, type Operation } from "@sunreye/scene";
import { DataTexture, Material, Mesh, type Object3D } from "three";
import { baked } from "../../../../../../packages/builder/src/editor/bake-after-save.ts";
import { ShownBake } from "../../../../../../packages/builder/src/editor/baked.ts";
import carUrl from "../../../../../../packages/builder/src/editor/car.glb?url";
import {
  DEFAULT_BODY,
  sceneGarage,
} from "../../../../../../packages/builder/src/editor/default-car.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { encoded } from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { done, RECTANGLE_HOUSE, wasm } from "./canvas.harness.ts";

const place = (ground: [number, number], device: number, body?: string): Operation => ({
  op: "add",
  object: { kind: "carPlace", device, ...(body !== undefined && { body }) },
  place: { ground },
});

/** The mean texel of the occlusion each surface of `car` takes, 0 to 255; none without. */
function darkening(car: Object3D | undefined): (number | undefined)[] {
  return (car?.getObjectsByProperty("isMesh", true) ?? []).map((mesh) => {
    const material: unknown = mesh instanceof Mesh ? mesh.material : undefined;

    const texture =
      material instanceof Material && "aoMap" in material ? material.aoMap : undefined;

    const data = texture instanceof DataTexture ? texture.image.data : undefined;

    return data instanceof Uint8Array
      ? data.reduce((sum, texel) => sum + texel, 0) / data.length
      : undefined;
  });
}

test("the default body's hash is the shipped body's", async () => {
  const digest = await crypto.subtle.digest("SHA-256", await (await fetch(carUrl)).arrayBuffer());

  expect(
    [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
  ).toBe(DEFAULT_BODY);
});

test("the dashboard's default car draws the shipped bake, its patch and its own darkening, asking the core for none", async () => {
  const engine = openEngine(wasm);
  const renderer = new Renderer(document.createElement("canvas"));
  const { scene } = renderer.baking().studio;
  const asked: string[] = [];

  // The default body, and the same file uploaded: named by its hash.
  for (const operation of [RECTANGLE_HOUSE, place([8, 0.5], 1), place([14, 0.5], 2, DEFAULT_BODY)])
    renderer.show(done(engine.apply(operation)));

  const kept = await baked(renderer);
  const bake = new ShownBake(renderer);

  await bake.show((await encoded(kept.map, kept.fingerprint)).slice().buffer);
  renderer.park(
    new Set([1, 2]),
    sceneGarage(
      async () => (await fetch(carUrl)).arrayBuffer(),
      (id) => {
        asked.push(id);

        // oxlint-disable-next-line unicorn/no-useless-undefined -- the reader's answer where there is none.
        return Promise.resolve(undefined);
      },
    ),
  );
  await expect.poll(() => scene.getObjectsByProperty("name", "patch")).toHaveLength(2);

  for (const car of scene.getObjectsByProperty("name", "car")) {
    const darkened = darkening(car).filter((mean) => mean !== undefined);

    expect(darkened.length).toBeGreaterThan(0);
    expect(Math.min(...darkened)).toBeLessThan(250);
  }

  expect(asked).toEqual([]);

  bake.stop();
  renderer.dispose();
});
