// The editor's working parts, as they reach one another (#908): the controller makes them in
// order and each takes of this one bundle what it needs, so nothing forwards for another.
import type { Engine } from "@sunreye/scene";
import type { Drag } from "./drag.ts";
import type { Labels } from "./labels.ts";
import type { Mode } from "./filter.ts";
import type { ChosenMode } from "./mode.ts";
import type { Picks } from "./picks.ts";
import type { Steps } from "./steps.ts";
import type { Surfaces } from "./surfaces.ts";
import type { Time, Weathering } from "./time.ts";
import type { Views } from "./views.ts";

export interface Workings {
  readonly engine: Readonly<Engine>;
  readonly picks: Picks;
  readonly session: Pick<Surfaces["session"], "edited">;
  readonly views: Views;
  readonly drag: Drag;
  readonly steps: Steps;
  readonly surfaces: Surfaces;
  readonly labels: Labels;
  readonly time: Time;
  readonly weather: Weathering;
  /** What picks show, with a refused year's ids red in Ertrag (`year-red.ts`). */
  readonly year: { readonly picking: (given: Picks["shown"]) => Picks["shown"] };
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** The mode chosen now, by name and as it runs, and the modes the filter offers. */
  readonly mode: () => Mode;
  readonly chosen: () => ChosenMode;
  readonly modes: () => readonly Mode[];
  /** Chooses `mode`, made anew. */
  readonly choose: (mode: Mode) => void;
  /** A double click on an object on canvas `name`: the roof view of a roof face, or of the face a module lies on, opens, else Edit shape
   * is entered. */
  readonly enter: (name: string) => void;
}
