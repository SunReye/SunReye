// The builder's weather in the studio (ADR 23 *Builder*, *Light*, #1022): a closed sky takes the
// sun's shadows, rain or snow under a clear sky keep them, fog closes the air in, and lying snow
// whitens the floor; while something is picked fog and wet ground are left out, lying snow is
// not. What is read is the studio's lights, its fog and its floor as they stand. Nothing here
// judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's lights, read in place. */
import "../../app.css";
import { DirectionalLight, Fog, Mesh, MeshStandardMaterial, PerspectiveCamera } from "three";
import { expect, test } from "vitest";
import { Stage } from "../../../../../../packages/builder/src/editor/stage.svelte.ts";
import {
  trialOf,
  type Layers,
} from "../../../../../../packages/builder/src/editor/weather-layers.ts";

const NOON = { zenith: 30, azimuth: 0 };

const CLEAR: Layers = { sky: "clear", fall: "none", fog: false, lying: false };

/** A studio on a canvas of its own: its sun's shadow, its fog's reach and its floor's colour as
 * they stand under `layers`, `exactly` as while something is picked. */
function under(layers: Layers, exactly = false) {
  const stage = new Stage(
    document.createElement("canvas"),
    new PerspectiveCamera(),
    true,
    () => {},
    () => false,
  );

  stage.sun(NOON, { weather: trialOf(layers), exactly });

  const { scene } = stage.studio;
  const sun = scene.children.find((light) => light instanceof DirectionalLight);
  const floor = scene.getObjectByName("floor");

  if (sun === undefined || !(floor instanceof Mesh) || !(scene.fog instanceof Fog))
    throw new TypeError("no sun, floor or fog");

  const material: unknown = floor.material;

  if (!(material instanceof MeshStandardMaterial)) throw new TypeError("the floor has no finish");

  const seen = {
    shadow: sun.shadow.intensity,
    sun: sun.intensity,
    fog: scene.fog.far,
    floor: material.color.getHex(),
  };

  stage.dispose();

  return seen;
}

test("a closed sky takes the sun's shadow; rain or snow under a clear sky keep it", () => {
  const clear = under(CLEAR);

  expect(under({ ...CLEAR, sky: "overcast" }).shadow).toBeLessThan(clear.shadow);
  expect(under({ ...CLEAR, fall: "rain" }).shadow).toBe(clear.shadow);
  expect(under({ ...CLEAR, fall: "snow" }).sun).toBe(clear.sun);
  // A thunderstorm closes the sky whatever falls.
  expect(under({ ...CLEAR, sky: "thunder" }).sun).toBeLessThan(clear.sun);
});

test("fog closes the air in and lying snow whitens the floor; while something is picked the fog is left out, the snow not", () => {
  const clear = under(CLEAR);
  const fogged = under({ ...CLEAR, fog: true, lying: true });
  const picked = under({ ...CLEAR, fog: true, lying: true }, true);

  expect(fogged.fog).toBeLessThan(clear.fog);
  expect(fogged.floor).not.toBe(clear.floor);
  expect(picked.fog).toBe(clear.fog);
  expect(picked.floor).toBe(fogged.floor);
});
