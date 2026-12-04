// Ground occlusion bake under fog and flat surfaces (ADR 23, ADR 35): fogged air is never
// darkened by the ground bake, and a flat car place at y = 0.02 neither gets covered by the
// floor's bake at 3D angles nor bakes a black shadow onto the ground beneath it.
import { afterEach, expect, test } from "vitest";
import {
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
import { groundBake } from "../../../../../../packages/builder/src/scene/ground-bake.ts";
import { daylight, theme } from "../../../../../../packages/builder/src/scene/light.ts";
import { atlas, bake } from "../../../../../../packages/builder/src/scene/occlusion-bake.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";
import { DRY } from "../../../../../../packages/builder/src/scene/weather.ts";
import { look } from "./probe.harness.ts";
import { mean, SIDE } from "./studio-pixels.harness.ts";

let studio: Studio | undefined;

afterEach(() => {
  studio?.dispose();
  studio = undefined;
});

function halved() {
  const ground = new PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
  const map = new DataTexture(new Uint8Array([0, 0, 255, 255]), 4, 1, RedFormat);

  ground.setAttribute("uv1", new BufferAttribute(ground.getAttribute("uv").array, 2));
  map.needsUpdate = true;

  return groundBake(ground, map);
}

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

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- reads its GL context.
function at(opened: Studio, x: number, z: number): number {
  const gl = opened.renderer.getContext();
  const seen = new Vector3(x, 0, z).project(opened.camera);
  const [column, row] = [seen.x, seen.y].map((v) => Math.round(((v + 1) / 2) * SIDE) - 2);
  const pixels = new Uint8Array(5 * 5 * 4);

  gl.readPixels(column ?? 0, row ?? 0, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  return mean([...pixels].filter((_, i) => i % 4 !== 3));
}

test("in thick fog, a closed ground bake never darkens the fog itself", () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);

  camera.position.set(0, 60, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  studio = new Studio(document.createElement("canvas"), camera, () => look("medium"));
  studio.setSize(SIDE, SIDE);
  studio.frame(new Vector3(0, 0, 0), 10);
  studio.light(daylight([0, 1, 0.2]), theme(false), new Color(0.95, 0.95, 0.96), {
    ...DRY,
    fog: 1,
  });
  studio.scene.add(...halved());
  studio.render();

  const [west, east] = halves(studio);

  expect(east).toBeGreaterThan(100);
  expect(Math.abs(west - east)).toBeLessThan(8);
});

test("seen at a 3D angle, a flat car place at y = 0.02 is never blackened by the ground bake underneath", () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);

  camera.position.set(0, 22, 32);
  camera.lookAt(0, 0, 0);
  studio = new Studio(document.createElement("canvas"), camera, () => look("medium"));
  studio.setSize(SIDE, SIDE);
  studio.frame(new Vector3(0, 0, 0), 10);
  studio.light(daylight([0, 1, 0.2]), theme(false), new Color(0.95, 0.95, 0.96));

  const carPlace = new Mesh(
    new PlaneGeometry(6, 6).rotateX(-Math.PI / 2).translate(-4, 0.02, 0),
    new MeshStandardMaterial({ color: 0xa9acb0, roughness: 0.92 }),
  );

  studio.scene.add(carPlace, ...halved());
  studio.render();

  const onPlace = at(studio, -4, 0);
  const openFloor = at(studio, 4, 0);

  expect(openFloor).toBeGreaterThan(120);
  expect(onPlace).toBeGreaterThan(100);
});

test("a flat car place never bakes a black shadow onto the ground right beneath it", async () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);

  studio = new Studio(document.createElement("canvas"), camera, () => look("medium"));
  studio.setSize(SIDE, SIDE);

  const carPlace = new Mesh(
    new PlaneGeometry(2.5, 5).rotateX(-Math.PI / 2).translate(0, 0.02, 0),
    new MeshStandardMaterial(),
  );

  carPlace.updateMatrixWorld();

  const laid = atlas({ receivers: [carPlace], occluders: [], unoccluding: new Set([carPlace]) });
  const { ground } = await bake(studio.renderer, laid);
  const lowest = (ground ?? new Uint8Array()).reduce((low, value) => Math.min(low, value), 255);

  expect(lowest).toBeGreaterThan(240);
});
