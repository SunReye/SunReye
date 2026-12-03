// The editor's bake after a Save (ADR 35 Occlusion bake): each scene a Save kept, baked on a
// canvas's GPU into the host's bakes, the frame watch held meanwhile.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes and renderer. */
import type { Engine } from "@sunreye/scene";
import { InstancedMesh } from "three";
import { motion } from "../motion/tier.svelte.ts";
import { fingerprint } from "../scene/bake-file.ts";
import { atlas, bake, type Meshes } from "../scene/occlusion-bake.ts";
import { gpuOf, inSoftware } from "../scene/quality.ts";
import { Baker, type Bakes } from "./baker.ts";
import type { Model } from "./model.ts";
import type { Renderer } from "./renderer.ts";

/** What the bake covers: the engine's meshes in the order of their element ids, whatever is
 * hidden or painted, so a view lays the same atlas; the modules and the trim only darken. */
function covered({ solids, group }: Model): Meshes {
  group.updateMatrixWorld(true);

  return {
    receivers: [...solids].toSorted(([a], [b]) => a - b).map(([, solid]) => solid),
    occluders: group.children.filter((child) => child instanceof InstancedMesh),
  };
}

/** The bake of what `renderer` draws now, and the fingerprint of its atlas. */
async function baked(
  renderer: Renderer,
): Promise<{ readonly map: Uint8Array; readonly fingerprint: string }> {
  const { model, gl } = renderer.baking();
  const laid = atlas(covered(model));

  try {
    return { map: await bake(gl, laid), fingerprint: await fingerprint(laid) };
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
    software: () => inSoftware(gpuOf(renderer.baking().gl.getContext())),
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
