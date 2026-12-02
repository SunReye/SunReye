// The controller's parts, made in the order they need one another (#908), and the desk a mode is
// handed of them. The controller holds the mode chosen and the view state; the rest is here.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts change in place. */
import { Drag } from "./drag.ts";
import { Labels } from "./labels.ts";
import { railingOf, type Desk } from "./mode.ts";
import type { Opening } from "./opening.ts";
import { Picks } from "./picks.ts";
import { Steps } from "./steps.ts";
import { Surfaces } from "./surfaces.ts";
import { Views } from "./views.ts";
import type { Published } from "./view.ts";
import type { Workings } from "./workings.ts";

export type { Workings };

/** What the controller is to its parts. */
export interface Own extends Pick<Workings, "mode" | "chosen" | "modes" | "choose" | "enter"> {
  /** A Save's answer changed what shows. */
  readonly changed: () => void;
  /** Puts the filter named so in force. */
  readonly inForce: (name: string) => void;
}

/** The parts of an editor on `opening`'s engine and document: one the engine does not read throws
 * its refusal. */
export function assembled(
  { engine, clock, filters, canvases, views: keeping, ...opening }: Readonly<Opening>,
  { changed, inForce, ...own }: Own,
): Workings {
  const views = new Views({ engine, canvases, now: clock.now, keeping });
  const picks = new Picks(engine, filters);

  picks.known.plant = opening.plant;

  const surfaces = new Surfaces({
    ...opening,
    ...clock,
    engine,
    picks,
    root: filters[0].name,
    changed,
    stepped: (result) => steps.stepped(result),
    framed: () => {
      views.frame();
    },
    inForce,
    running: () => drag.running,
    middle: () => views.middle(),
  });

  const { session } = surfaces;
  const drag = new Drag(engine, picks, session);

  const steps = new Steps(engine, picks, session, (deleted) => {
    views.leave((face) => deleted.includes(face));
  });

  const labels = new Labels({
    picks,
    views,
    running: () => drag.running,
    string: () => surfaces.listing.stringing.picked,
    reading: (ids) => picks.read(ids),
  });

  return { ...own, engine, picks, session, views, drag, steps, surfaces, labels, now: clock.now };
}

/** The desk of a mode pressed on canvas `name`. */
export function deskOf(
  name: string,
  { engine, views, picks, steps, drag, surfaces, choose, now }: Workings,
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
      const picked = picks.click(ray, adding);

      if (!adding) views.clicked(name, picked?.id, picks.filter);
    },
    face: (face) => {
      picks.take([{ id: face, kind: "face" }]);
      views.roof(name, face);
    },
    box: (box) => {
      picks.box(box, { camera, canvas });
    },
    hover: (ray) => {
      picks.hover(ray);
    },
    selection: picks.selected,
    railing: railingOf(picks.shown.inspected),
    grip: published.parts.grip,
    handles: published.view.handles,
  };
}
