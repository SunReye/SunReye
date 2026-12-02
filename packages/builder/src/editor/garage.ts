// What the host lends a car place's inspector (ADR 35 *Car places*, *Car body*): the plant's EVCC
// loadpoints to link one to, and the core's upload that names a body by its SHA-256. The engine
// checks neither: a place may name a device that is gone.
import { createContext, type Snippet } from "svelte";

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
}

/** The garage of the editor a car place's inspector is in, read as it shows; none where the host
 * lends none. */
export const [garageOf, lendGarage] = createContext<() => Garage | undefined>();

/** What the host shows first on the Surroundings level's page (ADR 33): Home's site action. The
 * editor lends it, so it is read as it is now. */
export const [surroundingsOf, lendSurroundings] = createContext<() => Snippet | undefined>();
