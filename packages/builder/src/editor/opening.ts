// What an editor is opened on (#908): an engine of its own, the host's clock, store, filters
// and canvases, the stored document and where the browser keeps the last views.
import type { Engine } from "@sunreye/scene";
import type { Filter } from "./filter.ts";
import type { Store } from "./session.ts";
import type { Keeping, Look } from "./views.ts";

/** The time, held by the host so that a test holds it. */
export interface Clock {
  /** Milliseconds since 1970. */
  readonly now: () => number;
}

export interface Opening {
  /** An engine of its own: the editor edits the scene it holds. */
  readonly engine: Readonly<Engine>;
  readonly clock: Clock;
  readonly store: Store;
  /** The host's filters (ADR 31): the first is in force at the start. */
  readonly filters: readonly [Filter, ...Filter[]];
  /** The stored document the scene opens on; none for an empty scene. */
  readonly document?: string;
  /** The host's canvases by name, each with the camera it opens on (ADR 32): one canvas, or the
   * Plan and the 3D camera side by side. One 3D canvas where it names none. */
  readonly canvases?: Readonly<Record<string, Look>>;
  /** Where the browser keeps each canvas's last view. */
  readonly views?: Keeping;
}
