// The default car body and its occlusion bake, both shipped with SunReye (ADR 35 *Car body*,
// *Cars*).
import type { Group } from "three";
import { loadCar } from "./bodies.ts";
import carBakeUrl from "./car.bake.png?url";
import carUrl from "./car.glb?url";

/** The default body, dressed and unpainted. */
export const defaultCar = (): Promise<Group> => loadCar(carUrl);

/** The default body's bake. */
export const defaultCarBake = async (): Promise<ArrayBuffer> =>
  (await fetch(carBakeUrl)).arrayBuffer();
