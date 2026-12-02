// The time slider's light in the browser (ADR 35 *Light*, #1003): the studio is lit from the
// slider's sun as pv reckons it, its shadow cast from there, the sky's light darkening and the
// lamps coming on across dusk; with no slider, from the fixed afternoon with no lamps. What is
// read is the studio's lights and the model's lamps as they stand. Nothing here judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's lights, read in place. */
import "../../app.css";
import { DirectionalLight, HemisphereLight, PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";
import { sunward } from "../../../../../../packages/builder/src/scene/light.ts";
import { toThree } from "../../../../../../packages/builder/src/scene/vector.ts";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { Stage } from "../../../../../../packages/builder/src/editor/stage.svelte.ts";

const NOON = { zenith: 30, azimuth: 0 };
const NIGHT = { zenith: 110, azimuth: 160 };

/** A studio on a canvas of its own, and its sun and its sky's light as they stand. */
function staged() {
  const stage = new Stage(
    document.createElement("canvas"),
    new PerspectiveCamera(),
    true,
    () => {},
    () => false,
  );

  const lights = stage.studio.scene.children;
  const sun = lights.find((light) => light instanceof DirectionalLight);
  const sky = lights.find((light) => light instanceof HemisphereLight);

  if (sun === undefined || sky === undefined) throw new Error("the studio has no sun or sky");

  return {
    stage,
    sun,
    sky,
    /** Toward where the sun's light comes from, in three.js's frame. */
    toward: () => sun.position.clone().sub(sun.target.position).normalize(),
  };
}

test("the slider's sun lights the studio and casts its shadow as pv reckons it; at night the sky darkens and the lamps are on", () => {
  const { stage, sun, sky, toward } = staged();

  const noon = stage.sun(NOON);

  expect(toward().distanceTo(new Vector3(...toThree(sunward(NOON))))).toBeLessThan(1e-6);
  expect(sun.intensity).toBeGreaterThan(0);
  expect(sun.shadow.intensity).toBeGreaterThan(0);
  expect(noon.lamps).toBe(0);

  const day = { sun: sun.intensity, sky: sky.color.getHSL({ h: 0, s: 0, l: 0 }).l };
  const night = stage.sun(NIGHT);

  expect(night.lamps).toBe(1);
  expect(sun.intensity).toBeLessThan(day.sun);
  expect(sky.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(day.sky);

  stage.dispose();
});

test("without a slider the studio keeps the fixed afternoon, with no lamps", () => {
  const { stage, toward } = staged();

  stage.sun(NIGHT);

  // oxlint-disable-next-line unicorn/no-useless-undefined -- no slider is a sun of none.
  const afternoon = stage.sun(undefined);
  const [east, up, south] = toward().toArray();

  expect(afternoon.lamps).toBe(0);
  // The afternoon sun from the west-south-west, 42° high.
  expect(east).toBeLessThan(0);
  expect(south).toBeGreaterThan(0);
  expect(up).toBeCloseTo(Math.sin((42 * Math.PI) / 180));

  stage.dispose();
});

test("the model's lamps come on with the light's and go out without it", () => {
  const model = new Model();

  model.light(1);

  expect(model.glow.on).toBe(true);

  model.light(0);

  expect(model.glow.on).toBe(false);
});
