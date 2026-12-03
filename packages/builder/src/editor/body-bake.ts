// A car body's bake after its upload (ADR 35 *Cars*): the browser that uploaded the GLB bakes it on
// a GPU of its own and stores it under the body's id, after any bake under way. A browser that
// draws in software, a body whose bake the core holds and bytes that are no GLB bake nothing, and
// a failure is dropped: the body shows without occlusion or patch.
import { WebGLRenderer } from "three";
import { motion } from "../motion/tier.svelte.ts";
import { gpuOf, inSoftware } from "../scene/quality.ts";
import { parsed } from "./bodies.ts";
import { Baker, type Bakes } from "./baker.ts";
import { bakeCar } from "./car-bake.ts";

/** Bakes the body `glb`, uploaded as `id`, into `bakes`; resolves once done or dropped. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Blob, read as it is.
export async function bakeBody(glb: Blob, id: string, bakes: Bakes): Promise<void> {
  let renderer: WebGLRenderer;

  try {
    renderer = new WebGLRenderer({ canvas: document.createElement("canvas") });
  } catch {
    // No WebGL2: no bake.
    return;
  }

  const baker = new Baker(bakes, {
    software: () => inSoftware(gpuOf(renderer.getContext())),
    key: () => id,
    hold: () => motion.hold(),
    bake: async () => bakeCar(renderer, await parsed(await glb.arrayBuffer())),
  });

  try {
    await baker.bake(id);
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
