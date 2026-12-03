// The editor's bake after a Save (ADR 35 *Who bakes*, #1052): asks when a saved scene lacks a bake
// on a GPU browser, then bakes it on a canvas's GPU into the host's bakes with pass progress and
// cancellation, the frame watch held meanwhile.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes and renderer. */
import { bakeKeyOf, type Engine } from "@sunreye/scene";
import { motion } from "../motion/tier.svelte.ts";
import { storedBake, type Stored } from "../scene/bake-file.ts";
import { atlas, type BakeOptions } from "../scene/occlusion-bake.ts";
import { BakePrompt } from "./bake-prompt.ts";
import { Baker, type Bakes } from "./baker.ts";
import { covered } from "./baked.ts";
import type { Renderer } from "./renderer.ts";

/** The bake of what `renderer` draws now, as it is stored. */
export function baked(renderer: Renderer, options?: BakeOptions): Promise<Stored> {
  const { model, studio } = renderer.baking();

  return storedBake(studio.renderer, atlas(covered(model)), options);
}

/** The interactive bake prompt for scenes a Save kept on `renderer`'s GPU into `bakes`; none where
 * there are none. */
export function bakedOn(
  renderer: Renderer | undefined,
  engine: Readonly<Engine>,
  bakes: Bakes | undefined,
): BakePrompt | undefined {
  if (renderer === undefined || bakes === undefined) return undefined;

  const baker = new Baker(bakes, {
    software: () => renderer.baking().software(),
    key: () => bakeKeyOf(engine),
    hold: () => motion.hold(),
    bake: (options) => baked(renderer, options),
  });

  return new BakePrompt(baker);
}
