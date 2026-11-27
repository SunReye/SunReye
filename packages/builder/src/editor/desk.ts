// What a mode reaches of its editor (#908 *Modes*): the camera of the canvas it is pressed on,
// navigation, picking, the drag and one-step edits.
import type { Operation } from "@sunreye/scene";
import type { Drag } from "./drag.ts";
import type { Picks } from "./picks.ts";
import type { Desk } from "./tool.ts";
import type { Published } from "./view.ts";
import type { Views } from "./views.ts";

/** The editor's parts a desk reaches. */
export interface Reach {
  readonly cameras: Views;
  readonly picks: Picks;
  readonly drag: Drag;
  readonly published: Published;
  /** Runs `operation` as one undo step; refused, nothing changed. */
  readonly edit: (operation: Operation) => boolean;
}

/** The desk of a mode pressed on canvas `name`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the editor's parts change in place.
export function deskOf(name: string, { cameras, picks, drag, published, edit }: Reach): Desk {
  const camera = cameras.cameraOf(name);
  const canvas = cameras.sizeOf(name);

  return {
    camera,
    canvas,
    drag: (by) => {
      cameras.dragged(name, by);
    },
    edit,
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
    begin: (operation) => drag.begin(operation),
    preview: (operation) => drag.preview(operation),
    commit: () => {
      drag.commit();
    },
    cancel: () => {
      drag.cancel();
    },
    amend: (operation) => drag.amend(operation),
  };
}
