// The occlusion bake (ADR 35 Occlusion bake): the sky each surface sees, ray-traced once over the
// scene's meshes into one 1024² map, read here through the UVs it lays, as a view applies it.
import { afterEach, expect, test } from "vitest";
import {
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Vector3,
} from "three";
import { look } from "./probe.harness.ts";
import {
  atlas,
  bake,
  BAKE_SIDE,
  type Atlas,
} from "../../../../../../packages/builder/src/scene/occlusion-bake.ts";
import type { Level } from "../../../../../../packages/builder/src/scene/quality.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";

const studios: Studio[] = [];

afterEach(() => {
  for (const studio of studios.splice(0)) studio.dispose();
});

function opened(level: Level): Studio {
  const studio = new Studio(
    document.createElement("canvas"),
    new PerspectiveCamera(40, 1, 0.1, 500),
    () => look(level),
  );

  studio.setSize(64, 64);
  studios.push(studio);

  return studio;
}

/** A 3 m wall, 4 m long and 0.3 m thick, standing on the ground across x. */
function wall(): Mesh {
  const standing = new Mesh(new BoxGeometry(4, 3, 0.3));

  standing.position.y = 1.5;
  standing.updateMatrixWorld();

  return standing;
}

/** The baked openness of the ground at (`x`, `z`), 0 to 255, found through the ground's UVs. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js geometry, a typed array.
function ground(laid: Atlas, pixels: Uint8Array, x: number, z: number): number {
  const [hit] = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0)).intersectObject(
    new Mesh(laid.ground),
  );

  if (hit?.uv1 === undefined) throw new Error(`The ground does not reach (${x}, ${z}).`);

  return (
    pixels[Math.floor(hit.uv1.y * BAKE_SIDE) * BAKE_SIDE + Math.floor(hit.uv1.x * BAKE_SIDE)] ??
    Number.NaN
  );
}

test("a wall standing on the floor darkens the floor at its foot, and the open floor sees the whole sky", async () => {
  const laid = atlas({ receivers: [wall()], occluders: [] });
  const pixels = await bake(opened("medium").renderer, laid);

  expect(pixels).toHaveLength(BAKE_SIDE * BAKE_SIDE);
  // 0.1 m out from the wall's face, halfway along it.
  expect(ground(laid, pixels, 0, 0.25)).toBeLessThan(170);
  // More than the bake's reach of 3 m from any part of the wall.
  expect(ground(laid, pixels, 4.6, 2.9)).toBeGreaterThan(250);
});

test("an instanced slab, a module's like, darkens the ground under it and takes no place in the map", async () => {
  const slab = new InstancedMesh(new BoxGeometry(2, 0.1, 2), undefined, 1);

  slab.setMatrixAt(0, new Matrix4().makeTranslation(10, 0.5, 0));
  slab.updateMatrixWorld();

  const laid = atlas({ receivers: [], occluders: [slab] });
  const pixels = await bake(opened("medium").renderer, laid);

  expect(laid.receivers).toEqual([]);
  expect(ground(laid, pixels, 10, 0)).toBeLessThan(128);
  expect(ground(laid, pixels, 13.9, 3.9)).toBeGreaterThan(250);
});

test("the same meshes bake the same map at Niedrig as at Ultra", async () => {
  const meshes = { receivers: [wall()], occluders: [] };

  const low = await bake(opened("low").renderer, atlas(meshes));
  const ultra = await bake(opened("ultra").renderer, atlas(meshes));

  expect(ultra).toEqual(low);
});
