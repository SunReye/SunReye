// A studio drawn in this browser's 3D quality (ADR 20 Look, Rendering quality) and under what
// this browser draws of the weather (ADR 23 "Off switch"), and counted while it is on show: a
// strain the frame watch measures then is its drawing's too.
import type { Lens } from "./lens.ts";
import { untrack } from "svelte";
import { motion } from "../motion/tier.svelte.ts";
import { focusEffects } from "./focus-effects.svelte.ts";
import { perf } from "./perf.svelte.ts";
import { weatherEffects } from "./weather-effects.svelte.ts";
import { quality } from "./quality.svelte.ts";
import { gpuOf, inSoftware, type Look } from "./quality.ts";
import { Studio } from "./studio.ts";
import { lightAlone, type SceneWeather } from "./weather.ts";

export interface Opened {
  readonly studio: Studio;
  /** What the studio is to draw now: read in an effect, it follows the choice and the tier. */
  readonly look: () => Look;
  /** Follows this browser's 3D quality and focus settings. */
  readonly follow: () => void;
  /** An occlusion bake is drawn, or no longer: live occlusion is off while it is, at every
   * level and tier (ADR 35 *Occlusion bake*). */
  readonly bake: (shown: boolean) => void;
  /** The browser draws in software: it bakes nothing (ADR 35 *Occlusion bake*). */
  readonly software: () => boolean;
  /** What the studio is to draw of `given`: read in an effect, it follows the Wettereffekte
   * switch. */
  readonly weather: (given: SceneWeather | undefined) => SceneWeather | undefined;
  /** The studio's first frame is drawn, or never will be: the frame watch settles from here
   * (ADR 21). */
  readonly settle: () => void;
  /** The studio is off show. */
  readonly close: () => void;
}

/** What this browser draws now: its 3D quality on its motion tier, and what the readout's
 * switches try in its place (ADR 21 "Measuring"). */
const look = (): Look => perf.tried(quality.look(motion.tier));

/** What this browser draws of `given`: its light alone while the Wettereffekte switch is off. */
const weather = (given: SceneWeather | undefined): SceneWeather | undefined =>
  given === undefined || weatherEffects.on ? given : lightAlone(given);

/** A studio on `canvas` in the look of the moment. */
export function openStudio(
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws on it.
  canvas: HTMLCanvasElement,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
  camera: Lens,
  editing: boolean,
): Opened {
  // Untracked: a caller's effect makes the studio once, and its own follows the look.
  const studio = new Studio(
    canvas,
    camera,
    (gpu) =>
      untrack(() => {
        quality.see(gpu);

        return look();
      }),
    editing,
  );

  let baked = $state(false);
  const hide = quality.show();
  const unmeasure = perf.show(studio);
  // Preparing the scene is no evidence of what the device holds.
  const settle = motion.hold();
  const unwatch = motion.watch();

  return {
    studio,
    look,
    follow() {
      studio.follow(baked ? { ...look(), occlusion: false } : look());
      studio.focus(editing ? { tiltShift: false, depthOfField: false } : focusEffects);
    },
    bake(shown) {
      baked = shown;
    },
    software: () => inSoftware(gpuOf(studio.renderer.getContext())),
    weather,
    settle,
    close() {
      settle();
      unmeasure();
      unwatch();
      hide();
    },
  };
}
