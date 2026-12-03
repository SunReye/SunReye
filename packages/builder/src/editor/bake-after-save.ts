// The editor's bake after a Save (ADR 35 Occlusion bake): each scene a Save kept, baked on a
// canvas's GPU into the host's bakes, the frame watch held meanwhile.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes and renderer. */
import type { Engine } from "@sunreye/scene";
import { motion } from "../motion/tier.svelte.ts";
import { storedBake, type Stored } from "../scene/bake-file.ts";
import { atlas } from "../scene/occlusion-bake.ts";
import { gpuOf, inSoftware } from "../scene/quality.ts";
import { Baker, type Bakes } from "./baker.ts";
import { covered } from "./baked.ts";
import type { Renderer } from "./renderer.ts";

/** The bake of what `renderer` draws now, as it is stored. */
export function baked(renderer: Renderer): Promise<Stored> {
  const { model, studio } = renderer.baking();

  return storedBake(studio.renderer, atlas(covered(model)));
}

/** Bakes each scene a Save kept on `renderer`'s GPU into `bakes`; none where there are none. */
export function bakedOn(
  renderer: Renderer | undefined,
  engine: Readonly<Engine>,
  bakes: Bakes | undefined,
): ((key: string) => void) | undefined {
  if (renderer === undefined || bakes === undefined) return undefined;

  const baker = new Baker(bakes, {
    software: () => inSoftware(gpuOf(renderer.baking().studio.renderer.getContext())),
    key: () => {
      const key = engine.bakeKey();

      // Refused while a drag runs.
      return key instanceof Object ? undefined : key;
    },
    hold: () => motion.hold(),
    bake: () => baked(renderer),
  });

  return (key) => {
    void baker.bake(key);
  };
}
