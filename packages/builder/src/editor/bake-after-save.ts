// The editor's bake after a Save (ADR 35 Occlusion bake): each scene a Save kept, baked on a
// canvas's GPU into the host's bakes, the frame watch held meanwhile.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes and renderer. */
import type { Engine } from "@sunreye/scene";
import { motion } from "../motion/tier.svelte.ts";
import { fingerprint } from "../scene/bake-file.ts";
import { atlas, bake } from "../scene/occlusion-bake.ts";
import { gpuOf, inSoftware } from "../scene/quality.ts";
import { Baker, type Bakes } from "./baker.ts";
import { covered } from "./baked.ts";
import type { Renderer } from "./renderer.ts";

/** The bake of what `renderer` draws now, and the fingerprint of its atlas. */
export async function baked(
  renderer: Renderer,
): Promise<{ readonly map: Uint8Array; readonly fingerprint: string }> {
  const { model, studio } = renderer.baking();
  const laid = atlas(covered(model));

  try {
    return { map: await bake(studio.renderer, laid), fingerprint: await fingerprint(laid) };
  } finally {
    for (const geometry of [...laid.receivers, laid.ground]) geometry.dispose();
  }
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
