// What the host lends the editor: a car place's inspector gets the plant's EVCC loadpoints to link
// one to, and the core's upload that names a body by its SHA-256 (ADR 35 *Car places*, *Car body*;
// the engine checks neither: a place may name a device that is gone).
import { createContext } from "svelte";
import type { Bakes } from "./baker.ts";
import { bakeBody } from "./body-bake.ts";
import { DEFAULT_BODY } from "./default-car.ts";

/** One of the plant's EVCC loadpoint devices: the core's device id and its name. */
export interface Loadpoint {
  readonly id: number;
  readonly name: string;
}

export interface Garage {
  readonly loadpoints: readonly Loadpoint[];
  /** Stores a GLB through the host; answers the body's id, or why it was refused in the host's
   * words. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Blob is sent as it is.
  upload(glb: Blob): Promise<{ readonly body: string } | { readonly why: string }>;
  /** Where the host keeps bodies' bakes, by the body's id (ADR 35 *Cars*); none bakes none. */
  readonly bakes?: Bakes | undefined;
}

/** Uploads `glb` through `garage`; once stored, its bake follows (ADR 35 *Cars*): nothing waits
 * for it, and a failure leaves the body without one. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a Blob is sent as it is.
export async function uploadBody(garage: Garage, glb: Blob): ReturnType<Garage["upload"]> {
  const answer = await garage.upload(glb);

  // The shipped body's bake ships with it.
  if ("body" in answer && answer.body !== DEFAULT_BODY && garage.bakes !== undefined)
    void bakeBody(glb, answer.body, garage.bakes);

  return answer;
}

/** The garage of the editor a car place's inspector is in, read as it shows; none where the host
 * lends none. */
export const [garageOf, lendGarage] = createContext<() => Garage | undefined>();
