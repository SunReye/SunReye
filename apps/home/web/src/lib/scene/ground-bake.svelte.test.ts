// The occlusion bake on the ground (ADR 35 Occlusion bake, ADR 33): the bake's ground darkens the
// studio floor, or the aerial image where it lies over the floor, through the ground's UVs.
import { afterEach, expect, test } from "vitest";
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Vector3,
} from "three";
import { look } from "./probe.harness.ts";
import { mean, SIDE } from "./studio-pixels.harness.ts";
import { Aerial, pictureOf } from "../../../../../../packages/builder/src/scene/aerial.ts";
import { aoTexture } from "../../../../../../packages/builder/src/scene/ao-map.ts";
import { groundBake } from "../../../../../../packages/builder/src/scene/ground-bake.ts";
import {
  atlas,
  bake,
  GROUND_SIDE,
} from "../../../../../../packages/builder/src/scene/occlusion-bake.ts";
import { daylight, theme } from "../../../../../../packages/builder/src/scene/light.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";

let studio: Studio | undefined;

afterEach(() => {
  studio?.dispose();
  studio = undefined;
});

/** A studio seen from straight above the ground's middle, at noon. */
function above(): Studio {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);

  camera.position.set(0, 30, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  studio = new Studio(document.createElement("canvas"), camera, () => look("medium"));
  studio.setSize(SIDE, SIDE);
  studio.frame(new Vector3(0, 0, 0), 10);
  studio.light(daylight([0, 1, 0.2]), theme(false), new Color(0.95, 0.95, 0.96));

  return studio;
}

/** A ground 20 m square whose bake reads `west` on its west half and open sky on its east. */
function halved(west = 0) {
  const ground = new PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
  const map = new DataTexture(new Uint8Array([west, west, 255, 255]), 4, 1, RedFormat);

  ground.setAttribute("uv1", new BufferAttribute(ground.getAttribute("uv").array, 2));
  map.needsUpdate = true;

  return groundBake(ground, map);
}

/** The mean of every colour channel over the picture's west and east thirds: the bake darkens
 * them alike, never tints. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- reads its GL context.
function halves(opened: Studio): [number, number] {
  const gl = opened.renderer.getContext();
  const pixels = new Uint8Array(SIDE * SIDE * 4);

  gl.readPixels(0, 0, SIDE, SIDE, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  const third = (from: number) =>
    mean(
      Array.from({ length: SIDE * SIDE }, (_, i) => i).flatMap((i) =>
        Math.floor(((i % SIDE) * 3) / SIDE) === from
          ? [0, 1, 2].map((channel) => pixels[i * 4 + channel] ?? 0)
          : [],
      ),
    );

  return [third(0), third(2)];
}

test("the bake darkens the studio floor where it is closed and leaves it where it is open", () => {
  const opened = above();

  opened.scene.add(...halved());
  opened.render();

  const [west, east] = halves(opened);

  expect(east).toBeGreaterThan(150);
  expect(west).toBeLessThan(east / 4);
});

test("a path lying on the closed ground shows over it, not the dark ground it covers", () => {
  const opened = above();
  const path = new Mesh(new BoxGeometry(20, 0.004, 20), new MeshStandardMaterial());

  path.position.set(-10, 0.002, 0);
  opened.scene.add(path, ...halved());
  opened.render();

  const [west, east] = halves(opened);

  expect(west).toBeGreaterThan(east / 2);
});

/** A white aerial image 30 m square laid over the floor, which gives way to it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- it adds to its scene.
function aerialOver(opened: Studio): void {
  const aerial = new Aerial();
  const white = document.createElement("canvas");

  const paint = white.getContext("2d");

  white.width = white.height = 4;

  if (paint !== null) {
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, 4, 4);
  }

  aerial.set(pictureOf(white), [
    [-15, -15],
    [15, -15],
    [15, 15],
    [-15, 15],
  ]);
  aerial.show(true);
  opened.floor(false);
  opened.scene.add(aerial.mesh, aerial.shadow);
}

test("over the aerial image the bake darkens the image, the floor given way to it", () => {
  const opened = above();

  aerialOver(opened);
  opened.scene.add(...halved());
  opened.render();

  const [west, east] = halves(opened);

  expect(east).toBeGreaterThan(150);
  expect(west).toBeLessThan(east / 4);
});

// Half the sky, 128, multiplies the linear colour by a half once: about 0.75 of the open side in
// sRGB; twice would give about 0.53.
test("half the sky darkens the floor, and the aerial image over it, once each, not twice", () => {
  for (const aerial of [false, true]) {
    const opened = above();

    if (aerial) aerialOver(opened);

    opened.scene.add(...halved(128));
    opened.render();

    const [west, east] = halves(opened);

    expect([aerial, west / east]).toEqual([aerial, expect.closeTo(0.75, 1)]);
    opened.dispose();
    studio = undefined;
  }
});

/** A studio seen low over the ground from 40 m off: the floor at a grazing angle, where a layer
 * lying on another fights it for depth. */
function grazing(): Studio {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);

  camera.position.set(0, 2, 40);
  camera.lookAt(0, 0, 0);
  studio = new Studio(document.createElement("canvas"), camera, () => look("medium"));
  studio.setSize(SIDE, SIDE);
  studio.frame(new Vector3(0, 0, 0), 60);
  studio.light(daylight([0, 1, 0.2]), theme(false), new Color(0.95, 0.95, 0.96));

  return studio;
}

/** A ground 200 m square whose bake reads `sky` all over. */
function even(sky: number) {
  const ground = new PlaneGeometry(200, 200).rotateX(-Math.PI / 2);
  const map = new DataTexture(new Uint8Array([sky, sky]), 2, 1, RedFormat);

  ground.setAttribute("uv1", new BufferAttribute(ground.getAttribute("uv").array, 2));
  map.needsUpdate = true;

  return groundBake(ground, map);
}

/** The red of each pixel in the picture's lowest quarter: ground, seen from `grazing`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- reads its GL context.
function groundRows(opened: Studio): number[] {
  const gl = opened.renderer.getContext();
  const pixels = new Uint8Array(SIDE * SIDE * 4);

  gl.readPixels(0, 0, SIDE, SIDE, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  return Array.from({ length: SIDE * (SIDE / 4) }, (_, i) => pixels[i * 4] ?? 0);
}

// Seen at a grazing angle, a layer at the floor's own height flickers in stripes as the camera
// moves if it does not win the depth test everywhere.
test("seen low over the ground, the bake darkens the floor and the aerial image everywhere", () => {
  for (const aerial of [false, true]) {
    const bare = grazing();

    if (aerial) aerialOver(bare);

    bare.render();

    const open = groundRows(bare);

    bare.dispose();

    const opened = grazing();

    if (aerial) aerialOver(opened);

    opened.scene.add(...even(128));
    opened.render();

    // A pixel the bake's layer lost keeps its open brightness.
    const lost = groundRows(opened).filter((red, i) => red > (open[i] ?? 0) * 0.95).length;

    expect([aerial, lost]).toEqual([aerial, 0]);
    opened.dispose();
    studio = undefined;
  }
});

// A car's patch fades in with the car (ADR 35 *Cars*): at half its opacity a closed bake takes
// half the light, about 0.73 of the open side in sRGB.
test("a ground bake drawn at half its opacity darkens half as much", () => {
  const opened = above();
  const decals = halved();

  for (const { material } of decals) for (const faded of [material].flat()) faded.opacity = 0.5;

  opened.scene.add(...decals);
  opened.render();

  const [west, east] = halves(opened);

  expect(west / east).toBeCloseTo(0.73, 1);
});

/** The mean colour channel of a few pixels around the ground point at `x`, `z`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- reads its GL context.
function at(opened: Studio, x: number, z: number): number {
  const gl = opened.renderer.getContext();
  const seen = new Vector3(x, 0, z).project(opened.camera);
  const [column, row] = [seen.x, seen.y].map((v) => Math.round(((v + 1) / 2) * SIDE) - 2);
  const pixels = new Uint8Array(5 * 5 * 4);

  gl.readPixels(column ?? 0, row ?? 0, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  return mean([...pixels].filter((_, i) => i % 4 !== 3));
}

// The bake as the baker makes it, not a map drawn by hand: a wall 8 m tall north to south at
// x = -6 closes half the sky at its foot. The wall is baked, not drawn, so only the image shows.
test("over the aerial image a real wall's bake darkens the image at the wall's foot", async () => {
  const opened = above();
  const wall = new Mesh(new BoxGeometry(0.3, 8, 20), new MeshStandardMaterial());

  wall.position.set(-6, 4, 0);
  wall.updateMatrixWorld();

  const laid = atlas({ receivers: [wall], occluders: [] });
  const { ground } = await bake(opened.renderer, laid);
  const map = aoTexture(ground ?? new Uint8Array(), GROUND_SIDE);

  aerialOver(opened);
  opened.scene.add(...groundBake(laid.ground, map));
  opened.render();

  const [foot, out, open] = [at(opened, -5.6, 0), at(opened, -3.4, 0), at(opened, 6, 0)];

  expect(open).toBeGreaterThan(150);
  expect(foot).toBeLessThan(open * 0.9);
  // Darkest at the foot, lighter away from the wall, never lighter than the open.
  expect(foot).toBeLessThan(out);
  expect(out).toBeLessThanOrEqual(open);
});
