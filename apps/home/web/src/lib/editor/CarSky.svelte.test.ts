// A parked car under the scene's occlusion bake (ADR 35 *Cars*), end to end: the scene's bake
// drawn by a view reaches its parked cars, which take their bodies' bakes darkened as much again
// as the scene's is where they stand, so a car at the house's foot reads darker than one in the
// open; whether a car parked before the bake showed or after, and none once the view stops.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
import { expect, test } from "vitest";
import { openEngine, type Operation } from "@sunreye/scene";
import { BoxGeometry, DataTexture, Group, Mesh, MeshPhysicalMaterial, type Object3D } from "three";
import { baked } from "../../../../../../packages/builder/src/editor/bake-after-save.ts";
import { ShownBake } from "../../../../../../packages/builder/src/editor/baked.ts";
import { layCar } from "../../../../../../packages/builder/src/editor/car-bake.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { encoded, fingerprint } from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { done, RECTANGLE_HOUSE, wasm } from "./canvas.harness.ts";

/** A body 2 m wide, 1.5 m high and 4 m long, painted as the default body is. */
function body(): Group {
  const paint = new MeshPhysicalMaterial();
  const group = new Group();

  paint.userData["paint"] = true;
  group.add(new Mesh(new BoxGeometry(2, 1.5, 4), paint));

  return group;
}

/** A bake of `body()` whose every texel sees half the sky. */
async function halfOpen(): Promise<ArrayBuffer> {
  const map = new Uint8Array(512 * 512).fill(128);

  return (await encoded(map, await fingerprint(layCar(body())))).slice().buffer;
}

const place = (ground: [number, number], device: number): Operation => ({
  op: "add",
  object: { kind: "carPlace", device },
  place: { ground },
});

/** The mean texel of the map a car's paint takes, 0 to 255; none without one. */
function painted(car: Object3D | undefined): number | undefined {
  const [mesh] = car?.getObjectsByProperty("isMesh", true) ?? [];
  const material: unknown = mesh instanceof Mesh ? mesh.material : undefined;
  const texture = material instanceof MeshPhysicalMaterial ? material.aoMap : undefined;

  const data = texture instanceof DataTexture ? texture.image.data : undefined;

  return data instanceof Uint8Array
    ? data.reduce((sum, texel) => sum + texel, 0) / data.length
    : undefined;
}

test("a car at the house's foot reads darker than one in the open, parked before the bake or after", async () => {
  const engine = openEngine(wasm);
  const renderer = new Renderer(document.createElement("canvas"));
  const { scene } = renderer.baking().studio;
  const cars = () => scene.getObjectsByProperty("name", "car");
  const patches = () => scene.getObjectsByProperty("name", "patch");

  for (const operation of [RECTANGLE_HOUSE, place([3.4, 0.5], 1), place([14, 0.5], 2)])
    renderer.show(done(engine.apply(operation)));

  const garaged = { template: () => Promise.resolve(body()), still: () => true, bake: halfOpen };

  renderer.park(new Set([1]), garaged);
  await expect.poll(() => cars()).toHaveLength(1);

  // The scene's bake leaves the cars out: they neither darken it nor take it.
  const kept = await baked(renderer);
  const bake = new ShownBake(renderer);

  await bake.show((await encoded(kept.map, kept.fingerprint)).slice().buffer);

  expect(patches()).toHaveLength(1);

  renderer.park(new Set([1, 2]), garaged);
  await expect.poll(() => patches()).toHaveLength(2);

  const [foot, open] = cars().toSorted((a, b) => a.position.x - b.position.x);

  expect(painted(open)).toBeCloseTo(128, 0);
  expect(painted(foot)).toBeLessThan((painted(open) ?? 0) - 2);

  bake.stop();

  expect(patches()).toHaveLength(0);
  expect(painted(foot)).toBeUndefined();

  renderer.dispose();
});
