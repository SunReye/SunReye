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
  >
>;
