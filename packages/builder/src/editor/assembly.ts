// The controller's parts, made in the order they need one another (#908), and the desk a mode is
// handed of them. The controller holds the mode chosen and the view state; the rest is here.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts change in place. */
import { Drag } from "./drag.ts";
import type { Opening } from "./opening.ts";
import { Labels } from "./labels.ts";
import { Picks } from "./picks.ts";
import { Steps } from "./steps.ts";
import { Surfaces } from "./surfaces.ts";
import { Time, Weathering, type Timing } from "./time.ts";
import { Views } from "./views.ts";
import type { Workings } from "./workings.ts";
import { YearRed } from "./year-red.ts";

export type { Workings };

export { deskOf, offered } from "./desk.ts";

export { partsOf } from "./parts.ts";

export type { TimeAsked } from "./time.ts";

export type { WeatherAsked } from "./weathering.ts";

/** What the controller is to its parts. */
export interface Own extends Pick<Workings, "mode" | "chosen" | "modes" | "choose" | "enter"> {
  /** The page's results, where the host runs them: the time slider's clear sky runs there. */
  readonly results: Timing["results"];
  /** A Save's answer changed what shows. */
  readonly changed: () => void;
  /** Puts the filter named so in force. */
  readonly inForce: (name: string) => void;
}

/** The parts of an editor on `opening`'s engine and document: one the engine does not read throws
 * its refusal. */
export function assembled(
  { engine, clock, filters, canvases, views: keeping, orbit, ...opening }: Readonly<Opening>,
  { changed, inForce, results, ...own }: Own,
): Workings {
  const { now } = clock;
  const views = new Views({ engine, canvases, now, keeping, orbit });
  const picks = new Picks(engine, filters);

  picks.known.plant = opening.plant;
  picks.sheeted = opening.sheeted ?? (() => false);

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
    mode: own.mode,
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
    powered: () => time.shown?.strings,
    reading: (ids) => picks.read(ids),
  });

  const time = new Time({ ...opening, engine, results, now, picks, changed });
  const year = new YearRed(engine, picks, results);
  const parts = { engine, picks, session, views, drag, steps, surfaces, labels, time, year, now };

  return { ...own, ...parts, weather: new Weathering({ ...opening, changed }) };
}
