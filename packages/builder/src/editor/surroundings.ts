// What the host lends the editor of the site around the plant (ADR 33): the Surroundings level's
// first row, the host's site action, and the aerial image under the canvases.
import { createContext, type Snippet } from "svelte";

export { Underlaid, type Lent } from "./underlay.svelte.ts";

/** What the host shows first on the Surroundings level's page (ADR 33): Home's site action. The
 * editor lends it, so it is read as it is now. */
export const [surroundingsOf, lendSurroundings] = createContext<() => Snippet | undefined>();
