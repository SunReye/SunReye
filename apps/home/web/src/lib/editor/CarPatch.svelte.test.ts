// A parked car in its body's occlusion bake (ADR 35 *Cars*): while the scene's bake is drawn, the
// car's surfaces take its body's map, darkened as much again as the scene's bake is where it
// stands, and its patch lies on the ground under it, fading in with it (about 350 ms; at once on
// the still tier). A body without a bake parks as before.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
import { afterEach, expect, test } from "vitest";
import { openEngine, type Operation } from "@sunreye/scene";
import {
  BoxGeometry,
  DataTexture,
  Group,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  type Object3D,
} from "three";
import { layCar } from "../../../../../../packages/builder/src/editor/car-bake.ts";
import { Parking, type Sky } from "../../../../../../packages/builder/src/editor/parking.ts";
import { encoded, fingerprint } from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { fakeFrames, playFrame, realTimers, settle } from "../motion/clock.harness.ts";
import { done, wasm } from "./canvas.harness.ts";

afterEach(() => {
  realTimers();
});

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

  return (await encoded({ map, fingerprint: await fingerprint(layCar(body())) })).slice().buffer;
}

const place = (ground: [number, number], device: number): Operation => ({
  op: "add",
  object: { kind: "carPlace", device },
  place: { ground },
});

/** Parking on places at x = 0 and x = 10, each car's bake read by `bake`, motion still or not. */
function parking(
  bake: (body: string | undefined) => Promise<ArrayBuffer | undefined>,
  still = false,
) {
  const engine = openEngine(wasm);
  const scene = new Group();
  const parked = new Parking(scene, () => {});

  for (const operation of [place([0, 0], 1), place([10, 0], 2)])
    parked.learn(done(engine.apply(operation)));

  return {
    scene,
    parked,
    park: () => {
      parked.park(new Set([1, 2]), {
        template: () => Promise.resolve(body()),
        still: () => still,
        bake,
      });
    },
  };
}

const cars = (scene: Object3D) => scene.getObjectsByProperty("name", "car");
const patches = (scene: Object3D) => scene.getObjectsByProperty("name", "patch");

interface Drawing {
  readonly opacity: number;
  readonly transparent: boolean;
}

/** How `decal` is drawn; none for no mesh. */
function drawingOf(decal: Object3D): Drawing[] {
  const material: unknown = decal instanceof Mesh ? decal.material : undefined;

  return material instanceof Material
    ? [{ opacity: material.opacity, transparent: material.transparent }]
    : [];
}

/** How the patch decals are drawn. */
const decalMaterials = (scene: Object3D): Drawing[] =>
  patches(scene)
    .flatMap((patch) => patch.children)
    .flatMap((decal) => drawingOf(decal));

/** The patch decals' opacities. */
const opacities = (scene: Object3D): number[] =>
  decalMaterials(scene).map(({ opacity }) => opacity);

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

/** Under a carport at x = 0 the scene's bake sees a fifth of the sky; at x = 10 all of it. */
const carport: Sky = (x) => (Math.abs(x) < 3 ? 0.2 : 1);

test("with the scene's bake drawn a car takes its body's, and its patch fades in with it over about 350 ms", async () => {
  fakeFrames();

  const { scene, parked, park } = parking(halfOpen);

  parked.sky(carport);
  park();
  await settle(() => patches(scene).length === 2);
  playFrame();

  const [first] = opacities(scene);
  // Mid-fade each decal keeps its place in the drawing order: the one on the aerial image draws
  // before what lies on the ground, as the scene's own does.
  const sorted = decalMaterials(scene).map(({ transparent }) => transparent);

  await settle(() => opacities(scene).every((opacity) => opacity === 1));

  expect(first).toBeLessThan(0.5);
  expect(sorted).toEqual([false, true, false, true]);
  expect(cars(scene)).toHaveLength(2);
});

test("on the still tier the patch is there at once", async () => {
  const { scene, parked, park } = parking(halfOpen, true);

  parked.sky(carport);
  park();
  await settle(() => patches(scene).length === 2);

  expect(opacities(scene).every((opacity) => opacity === 1)).toBe(true);
  // Laid at 4.7 m, drawn at the body's own 4 m: the patch is scaled as the car is drawn.
  expect(patches(scene).map(({ scale }) => scale.x)).toEqual([4 / 4.7, 4 / 4.7]);
});

test("a car under a carport is darker than the same car in the open", async () => {
  const { scene, parked, park } = parking(halfOpen, true);

  parked.sky(carport);
  park();
  await settle(() => patches(scene).length === 2);

  const [covered, open] = [...cars(scene)].toSorted((a, b) => a.position.x - b.position.x);

  expect(painted(open)).toBeCloseTo(128, 0);
  expect(painted(covered)).toBeCloseTo(26, 0);
});

test("the scene's bake coming dresses a parked car at once, and going takes its bake off", async () => {
  const { scene, parked, park } = parking(halfOpen, true);

  park();
  await settle(() => cars(scene).length === 2);

  expect(patches(scene)).toHaveLength(0);
  expect(painted(cars(scene)[0])).toBeUndefined();

  parked.sky(() => 1);

  expect(patches(scene)).toHaveLength(2);

  parked.sky();

  expect(patches(scene)).toHaveLength(0);
  expect(painted(cars(scene)[0])).toBeUndefined();
});

test("a body without a bake, or with bytes that are no bake, parks with no patch and no error", async () => {
  for (const bake of [
    // oxlint-disable-next-line unicorn/no-useless-undefined -- the reader's answer where there is no bake.
    () => Promise.resolve(undefined),
    () => Promise.resolve(new TextEncoder().encode("bake.none").buffer),
  ]) {
    const { scene, parked, park } = parking(bake, true);

    parked.sky(carport);
    park();
    // oxlint-disable-next-line no-await-in-loop -- one parking after the other.
    await settle(() => cars(scene).length === 2);

    expect(patches(scene)).toHaveLength(0);
    expect(painted(cars(scene)[0])).toBeUndefined();
  }
});
