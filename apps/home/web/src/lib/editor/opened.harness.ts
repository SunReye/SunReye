// What a test may open an editor with beside its document (see `bench`).
import type { Opening } from "../../../../../../packages/builder/src/editor/editor.ts";

/** What a test may open an editor with beside its document. */
export type Benched = Partial<
  Pick<
    Opening,
    | "canvases"
    | "views"
    | "filters"
    | "drafts"
    | "library"
    | "optimizers"
    | "microInverters"
    | "devices"
    | "plant"
    | "place"
    | "zone"
    | "production"
    | "weather"
    | "motion"
    | "corrections"
  >
> & {
  /** Where the bench's clock starts, ms since 1970; 27 November 2026, 14:30 where none. */
  readonly at?: number;
  /** The host has no levels: its filters gate every pick and every menu. */
  readonly unlevelled?: true;
};
