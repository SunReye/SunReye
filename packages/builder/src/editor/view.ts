// The editor's view state (#908): what every surface draws from, made of parts that are each
// another object whenever they changed, so a view is published only when one did.
import type { Camera } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { Picking } from "./picks.ts";
import type { Saving } from "./session.ts";
import type { Shown } from "./tool.ts";

/** Everything a surface of the editor draws from. */
export interface View extends Shown, Saving, Picking {
  readonly mode: Mode;
  /** The modes the filter offers that are built, Select first. */
  readonly modes: readonly Mode[];
  readonly camera: Camera;
}

/** What the view state is made of. */
export interface Parts {
  readonly mode: Mode;
  readonly modes: readonly Mode[];
  readonly camera: Camera;
  readonly saving: Saving;
  readonly shown: Shown;
  readonly picking: Picking;
}

const PARTS: readonly (keyof Parts)[] = ["mode", "modes", "camera", "saving", "shown", "picking"];

/** Whether no part of `after` is another object than in `before`. */
export const unchanged = (before: Parts, after: Parts): boolean =>
  PARTS.every((part) => after[part] === before[part]);

export const viewOf = ({ mode, modes, camera, saving, shown, picking }: Parts): View => ({
  mode,
  modes,
  camera,
  ...saving,
  ...picking,
  ...shown,
});
