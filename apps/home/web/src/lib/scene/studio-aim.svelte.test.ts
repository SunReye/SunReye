// A studio's camera can be swapped (the editor's 3D camera and its parallel ones share a canvas
// and one studio): after `aim` it draws as a studio made with that camera does.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws with these. */
import { afterEach, expect, test, vi } from "vitest";
import {
  BoxGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
} from "three";
import { daylight, theme } from "../../../../../../packages/builder/src/scene/light.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";
import { look } from "./probe.harness.ts";

const SIDE = 96;

const studios: Studio[] = [];

afterEach(() => {
  for (const studio of studios.splice(0)) {
    studio.renderer.domElement.remove();
    studio.dispose();
  }

  vi.restoreAllMocks();
});

/** A seeded stand-in for `Math.random`: the occlusion pass's noise, made with it, alike each run. */
function seeded(): () => number {
  let state = 1;

  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;

    return state / 4_294_967_296;
  };
}

/** A parallel camera high over the plot's south-east corner, looking at its middle. */
function parallel(): OrthographicCamera {
  const camera = new OrthographicCamera(-12, 12, 12, -12, 1, 500);

  camera.position.set(14, 18, 14);
  camera.lookAt(0, 0, 0);

  return camera;
}

/** A house-sized box on a floor under a noon sun, seen by `camera`. */
function open(camera: PerspectiveCamera | OrthographicCamera): Studio {
  vi.spyOn(Math, "random").mockImplementation(seeded());

  const canvas = document.createElement("canvas");

  document.body.append(canvas);

  const studio = new Studio(canvas, camera, () => look("medium"));

  studios.push(studio);
  studio.setSize(SIDE, SIDE);

  const box = new Mesh(new BoxGeometry(6, 5, 6), new MeshStandardMaterial());

  box.position.y = 2.5;
  box.castShadow = box.receiveShadow = true;
  studio.scene.add(box);
  studio.frame(new Vector3(), 10);
  studio.light(daylight([0, -0.5, 0.866]), theme(false), new Color(0.95, 0.95, 0.96));

  return studio;
}

/** The picture on the canvas, as its red channel. */
function picture(studio: Studio): number[] {
  const gl = studio.renderer.getContext();
  const pixels = new Uint8Array(SIDE * SIDE * 4);

  studio.render();
  gl.readPixels(0, 0, SIDE, SIDE, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  return Array.from({ length: SIDE * SIDE }, (_, i) => pixels[i * 4] ?? 0);
}

test("a studio aimed at a parallel camera draws what a studio made with it does", () => {
  const made = picture(open(parallel()));
  const aimed = open(new PerspectiveCamera(40, 1, 0.1, 500));

  aimed.aim(parallel());

  const swapped = picture(aimed);

  expect(swapped.some((red, i) => red !== made[i])).toBe(false);
  // The box stands out from the floor: something was drawn.
  expect(new Set(made).size).toBeGreaterThan(8);
});

test("aimed back at a perspective camera it draws as before", () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);

  camera.position.set(14, 12, 14);
  camera.lookAt(0, 2, 0);

  const first = open(camera);
  const before = picture(first);

  first.aim(parallel());
  picture(first);
  first.aim(camera);

  expect(picture(first)).toEqual(before);
});

test("a camera zoomed far out still shows the house: the air starts past the plot's far side", () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 2000);
  const studio = open(camera);

  // 500 m off, the farthest the editor's zoom reaches: clear air ends 320 m from a framing camera.
  camera.position.set(0, 0, 500);
  camera.lookAt(0, 0, 0);
  picture(studio);

  expect(studio.scene.fog).toMatchObject({ near: 510 });

  camera.position.set(0, 0, 35);
  picture(studio);

  expect(studio.scene.fog).toMatchObject({ near: 80, far: 320 });
});
