// What a mode reaches of its editor (#908 *Modes*): the camera of the canvas it is pressed on,
// navigation, picking, the engine's reads, the drag, one-step edits and the mode chosen.
import type { Mode } from "./filter.ts";
import type { Picks } from "./picks.ts";
import type { Steps } from "./steps.ts";
import type { Desk } from "./tool.ts";
import type { Published } from "./view.ts";
import type { Views } from "./views.ts";

/** The editor's parts a desk reaches. */
export interface Reach {
  readonly cameras: Views;
  readonly picks: Picks;
  readonly steps: Steps;
  readonly published: Published;
  /** Chooses `mode`, made anew. */
  readonly choose: (mode: Mode) => void;
}

/** The desk of a mode pressed on canvas `name`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the editor's parts change in place.
export function deskOf(name: string, { cameras, picks, steps, published, choose }: Reach): Desk {
  const camera = cameras.cameraOf(name);
  const canvas = cameras.sizeOf(name);

  return {
    camera,
    canvas,
    drag: (by) => {
      cameras.dragged(name, by);
    },
    edit: (operation) => steps.edit(operation),
    step: (operation) => steps.answer(operation),
    reads: steps.reads,
    buildings: () => picks.known.buildings(),
    buildingOf: (id) => picks.known.buildingOf(steps.reads, id),
    take: (picked) => {
      picks.take(picked);
    },
    choose,
    click: (ray, adding) => {
      const picked = picks.click(ray, adding);

      // A roof face clicked opens its roof view (ADR 32): only a filter that picks faces before
      // their parts does.
      if (!adding && picked?.kind === "face") cameras.roof(name, picked.id);
    },
    box: (box) => {
      picks.box(box, { camera, canvas });
    },
    hover: (ray) => {
      picks.hover(ray);
    },
    selection: picks.selected,
    grip: published.parts.grip,
    handles: published.view.handles,
    begin: (operation) => steps.drag.begin(operation),
    preview: (operation) => steps.drag.preview(operation),
    commit: () => {
      steps.drag.commit();
    },
    cancel: () => {
      steps.drag.cancel();
    },
    amend: (operation) => steps.drag.amend(operation),
  };
}
