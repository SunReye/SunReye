// The view state's parts as the controller's working parts stand (#908): each another object only
// where it changed, so the view is published only when one did.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts change in place. */
import type { State } from "../results/service.ts";
import { GRIPPED } from "./modes.ts";
import type { Toggles } from "./presses.ts";
import type { Parts } from "./view.ts";
import type { Workings } from "./workings.ts";

/** The parts of `parts`, with the pointer's toggles `presses` and the page's `results`. */
export function partsOf(
  parts: Workings,
  presses: Toggles,
  results: Omit<State, "maps"> | undefined,
): Parts {
  const mode = parts.mode();
  const { views } = parts;
  const time = parts.time.shown;

  return {
    mode,
    modes: parts.modes(),
    camera: views.cameraOf(views.first),
    cameras: views.shown,
    flying: views.flying,
    saving: parts.surfaces.shown,
    presses,
    shown: parts.chosen().shown,
    picking: parts.year.picking(parts.picks.shown),
    grip: parts.drag.gripOf(mode, GRIPPED.includes(mode)),
    labels: parts.labels.shown,
    results,
    time,
    weather: parts.weather.shown(time),
  };
}
