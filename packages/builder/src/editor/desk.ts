// What the controller reaches of its parts (#908): the desk a mode is handed, the camera and canvas
// it is pressed on and what of the scene and the selection it may read and change, and what is
// offered here (ADR 31), by the cameras, the surfaces or the modes the filter offers.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts change in place. */
import type { Mode } from "./filter.ts";
import { isToggle, isWireAction, offers, type Action } from "./keys.ts";
import { railingOf, type Desk } from "./mode.ts";
import type { Picks } from "./picks.ts";
import type { Steps } from "./steps.ts";
import { isSurfaced, type Surfaces } from "./surfaces.ts";
import type { Published } from "./view.ts";
import type { Views } from "./views.ts";
import type { Workings } from "./workings.ts";

/** The parts a desk reaches into. */
export interface Reached {
  readonly picks: Picks;
  readonly steps: Steps;
  readonly views: Views;
  readonly surfaces: Surfaces;
}

/** The desk of a mode pressed on canvas `name`. */
export function deskOf(
  name: string,
  { engine, views, picks, steps, drag, surfaces, choose, now }: Workings & Reached,
  published: Published,
): Desk {
  const camera = views.cameraOf(name);
  const canvas = views.sizeOf(name);

  return {
    camera,
    canvas,
    navigate: (by) => {
      views.dragged(name, by);
    },
    steps,
    reads: engine,
    known: picks.known,
    string: surfaces.listing.stringing.picked,
    orientationOn: (face, side) => surfaces.adding.orientationOn(face, side),
    drag,
    now,
    filter: picks.filter,
    take: (picked) => {
      picks.take(picked);
    },
    choose,
    click: (ray, adding) => {
      picks.click(ray, adding);
    },
    face: (face) => {
      picks.take([{ id: face, kind: "face" }]);
      views.roof(name, face);
    },
    box: (box) => {
      picks.box(box, { camera, canvas });
    },
    hover: (ray, at) => {
      picks.hover(ray, at);
    },
    selection: picks.selected,
    railing: railingOf(picks.shown.inspected),
    grip: published.parts.grip,
    handles: published.view.handles,
  };
}

/** Whether `action` is offered where `modes` are built, in `parts` as they stand. */
export function offered(
  action: Action,
  modes: readonly Mode[],
  { picks, steps, views, surfaces }: Reached,
): boolean {
  if (isToggle(action)) return true;

  if (isWireAction(action)) return modes.includes("wire");

  if (action === "alignView") return views.aligning;

  if (action === "roofView") return views.roofable(views.first, picks.picked).length > 0;

  if (isSurfaced(action)) return surfaces.offers(action);

  return offers(action, modes, {
    filter: picks.filter,
    picked: picks.picked,
    copied: steps.copied,
    grounded: picks.known.partless,
  });
}
