// What moves with the builder's weather (ADR 23 "Motion", #1022): rain or snow keeps the weather
// loop running on the full tier while nothing is picked; picking, a dry sky or the still tier
// stop it. What is read is whether the stage loops.
import "../../app.css";
import { flushSync } from "svelte";
import { PerspectiveCamera } from "three";
import { afterEach, expect, test } from "vitest";
import { motion } from "../../../../../../packages/builder/src/motion/tier.svelte.ts";
import { Stage } from "../../../../../../packages/builder/src/editor/stage.svelte.ts";
import {
  trialOf,
  type Layers,
} from "../../../../../../packages/builder/src/editor/weather-layers.ts";
import { settle } from "../motion/clock.harness.ts";

const NOON = { zenith: 30, azimuth: 0 };

const DRY: Layers = { sky: "clear", fall: "none", fog: false, lying: false };

let stage: Stage | undefined;

afterEach(() => {
  motion.lowPower = false;
  stage?.dispose();
  document.body.replaceChildren();
});

/** A stage on a canvas on screen. */
function staged(): Stage {
  const canvas = document.createElement("canvas");

  document.body.append(canvas);
  stage = new Stage(
    canvas,
    new PerspectiveCamera(),
    true,
    () => {},
    () => false,
  );

  return stage;
}

const weather = (layers: Layers, exactly = false) => ({ weather: trialOf(layers), exactly });

test("rain keeps the weather loop running while nothing is picked; picking and a dry sky stop it", async () => {
  const shown = staged();

  shown.sun(NOON, weather({ ...DRY, fall: "rain" }));
  await settle(() => shown.looping);

  shown.sun(NOON, weather({ ...DRY, fall: "rain" }, true));
  await settle(() => !shown.looping);

  shown.sun(NOON, weather({ ...DRY, fall: "snow" }));
  await settle(() => shown.looping);

  shown.sun(NOON, weather(DRY));
  await settle(() => !shown.looping);

  expect(shown.looping).toBe(false);
});

test("on the still tier nothing falls and nothing loops", async () => {
  const shown = staged();

  motion.lowPower = true;
  flushSync();
  shown.sun(NOON, weather({ ...DRY, fall: "rain" }));
  flushSync();
  await settle(() => true);

  expect(shown.looping).toBe(false);

  motion.lowPower = false;
  flushSync();
  await settle(() => shown.looping);
});
