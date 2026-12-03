// The default car body and its occlusion bake, both shipped with SunReye (ADR 35 *Car body*,
// *Cars*): the bake is found under the body's hash, so the default car, or the same file
// uploaded, draws it on every Home with no upload and no request to the core.
import type { Group } from "three";
import { motion } from "../motion/tier.svelte.ts";
import { loadCar } from "./bodies.ts";
import carBakeUrl from "./car.bake.png?url";
import carUrl from "./car.glb?url";
import type { Garaged } from "./parking.ts";

/** The shipped body's SHA-256, the id an upload of the same file is named by. */
export const DEFAULT_BODY = "60cd99c00a51fde2acadf5fe5ab7434560a516b5f8865143470f58d938050f94";

/** The default body, dressed and unpainted. */
const defaultCar = (): Promise<Group> => loadCar(carUrl);

/** What a view parks its cars with: the default body, uploads read by `body`, and each body's
 * bake, the shipped one's from SunReye itself and an upload's read by `bodyBake`. */
export function sceneGarage(
  body: Garaged["body"],
  bodyBake: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined,
): Garaged {
  return {
    template: defaultCar,
    body,
    still: () => motion.still,
    bake: async (id) =>
      id === undefined || id === DEFAULT_BODY
        ? (await fetch(carBakeUrl)).arrayBuffer()
        : bodyBake?.(id),
  };
}
