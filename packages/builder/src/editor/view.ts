// The editor's view state (#908): what every surface draws from, made of parts that are each
// another object whenever they changed, so a view is published only when one did.
import type { Camera } from "./camera.ts";
import type { Mode } from "./filter.ts";
import { handlesOf, movedBy, type Grip, type Handle } from "./gizmo.ts";
import type { Picking } from "./picking.ts";
import type { Saving } from "./session.ts";
import type { Shown } from "./tool.ts";
import { GRIPPED } from "./tools.ts";

/** Everything a surface of the editor draws from. */
export interface View extends Shown, Saving, Picking {
  readonly mode: Mode;
  /** The modes the filter offers that are built, Select first. */
  readonly modes: readonly Mode[];
  readonly camera: Camera;
  /** The mode's handles the camera shows, in scene coordinates. */
  readonly handles: readonly Handle[];
  /** What the mode waits for: an object picked. */
  readonly asks?: "object";
}

/** What the view state is made of. */
export interface Parts {
  readonly mode: Mode;
  readonly modes: readonly Mode[];
  readonly camera: Camera;
  readonly saving: Saving;
  readonly shown: Shown;
  readonly picking: Picking;
  /** Where the gizmo stands; none outside Move and Rotate and without a selection. */
  readonly grip: Grip | undefined;
}

const PARTS: readonly (keyof Parts)[] = [
  "mode",
  "modes",
  "camera",
  "saving",
  "shown",
  "picking",
  "grip",
];

/** Whether no part of `after` is another object than in `before`. */
export const unchanged = (before: Parts, after: Parts): boolean =>
  PARTS.every((part) => after[part] === before[part]);

export function viewOf({ mode, modes, camera, saving, shown, picking, grip }: Parts): View {
  const moved = grip && shown.offset ? movedBy(grip, shown.offset) : grip;
  const asks = GRIPPED.includes(mode) && picking.selection.length === 0;

  return {
    mode,
    modes,
    camera,
    ...saving,
    ...picking,
    ...shown,
    handles: handlesOf(mode, moved, camera),
    ...(asks && { asks: "object" }),
  };
}
