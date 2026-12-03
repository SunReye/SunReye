// A car body's occlusion bake (ADR 35 *Cars*): its darkening of itself and its patch on the
// ground, ray-traced once over the body seated at a set length into a 512² map, which a view
// reads through the atlas it lays again from the same body.
import { afterEach, expect, inject, test } from "vitest";
import { commands } from "vitest/browser";
import { Mesh, PerspectiveCamera, Raycaster, Vector3 } from "three";
import { look } from "./probe.harness.ts";
import { loadCar } from "../../../../../../packages/builder/src/editor/bodies.ts";
import { bakeCar, CAR, layCar } from "../../../../../../packages/builder/src/editor/car-bake.ts";
import carBakeUrl from "../../../../../../packages/builder/src/editor/car.bake.png?url";
import carUrl from "../../../../../../packages/builder/src/editor/car.glb?url";
import {
  decoded,
  encoded,
  fingerprint,
} from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";

const studios: Studio[] = [];

afterEach(() => {
  for (const studio of studios.splice(0)) studio.dispose();
});

function opened(): Studio {
  const studio = new Studio(
    document.createElement("canvas"),
    new PerspectiveCamera(40, 1, 0.1, 500),
    () => look("medium"),
  );

  studio.setSize(64, 64);
  studios.push(studio);

  return studio;
}

/** The baked openness of the patch at (`x`, `z`) about the seated car's middle, 0 to 255. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js geometry, a typed array.
function patch(laid: ReturnType<typeof layCar>, map: Uint8Array, x: number, z: number): number {
  const [hit] = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0)).intersectObject(
    new Mesh(laid.ground),
  );

  if (hit?.uv1 === undefined) throw new Error(`The patch does not reach (${x}, ${z}).`);

  return map[Math.floor(hit.uv1.y * CAR.side) * CAR.side + Math.floor(hit.uv1.x * CAR.side)] ?? 0;
}

test("the default sedan bakes into a 512² map: dark on the ground under it, open at the patch's rim", async () => {
  const car = await loadCar(carUrl);
  const { map, fingerprint: told } = await bakeCar(opened().renderer, car);
  const laid = layCar(car);

  expect(map).toHaveLength(CAR.side * CAR.side);
  expect(told).toBe(await fingerprint(laid));
  expect(patch(laid, map, 0, 0)).toBeLessThan(90);
  expect(patch(laid, map, 1.9, 3.2)).toBeGreaterThan(200);
});

test("a body is laid at one length whatever its own size, so every place with it shares the bake", async () => {
  const car = await loadCar(carUrl);
  const shrunk = car.clone();

  shrunk.scale.setScalar(0.01);

  expect(await fingerprint(layCar(shrunk))).toBe(await fingerprint(layCar(car)));
});

// The script that makes the default sedan's bake, which ships with SunReye (ADR 35 *Cars*): the
// same browser bake, run by `bun run car:bake` on a GPU.
test.runIf(inject("bakeCar") === true)("the default sedan's bake is made and written", async () => {
  const { map, fingerprint: told } = await bakeCar(opened().renderer, await loadCar(carUrl));
  const png = await encoded(map, told);

  await commands.writeFile(
    // From the web app's root, as Vitest resolves it.
    "../../../packages/builder/src/editor/car.bake.png",
    btoa(Array.from(png, (byte) => String.fromCodePoint(byte)).join("")),
    "base64",
  );
});

test("the default sedan's shipped bake is of the atlas a view lays for it", async () => {
  const car = await loadCar(carUrl);
  const stored = await decoded(await (await fetch(carBakeUrl)).arrayBuffer(), CAR.side);

  expect(stored?.fingerprint).toBe(await fingerprint(layCar(car)));
});

test("baked again, the default sedan's bake is the same file byte for byte", async () => {
  const car = await loadCar(carUrl);

  const [first, again] = [
    await bakeCar(opened().renderer, car),
    await bakeCar(opened().renderer, car),
  ];

  expect(await encoded(again.map, again.fingerprint)).toEqual(
    await encoded(first.map, first.fingerprint),
  );
});
