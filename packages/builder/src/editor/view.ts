// The editor's view state (#908): what every surface draws from, made of parts that are each
// another object whenever they changed, so a view is published only when one did.
import type { State } from "../results/service.ts";
import type { Seen } from "./cameras.ts";
import { handlesOf, movedBy, type Grip, type Handle } from "./gizmo.ts";
import type { Labelled } from "./labels.ts";
import type { Picking } from "./picking.ts";
import type { Toggles } from "./presses.ts";
import type { Shell } from "./surfaces.ts";
import type { TimeShown, WeatherShown } from "./time.ts";
import type { Shown } from "./mode.ts";
import { GRIPPED, SINGLE, type Mode } from "./modes.ts";

/** Everything a surface of the editor draws from. */
export interface View extends Shown, Shell, Picking, Toggles {
  readonly mode: Mode;
  /** The modes the filter offers that are built, Select first. */
  readonly modes: readonly Mode[];
  /** The camera of the editor's first canvas. */
  readonly camera: Seen["camera"];
  /** What each canvas shows, by the host's name for it. */
  readonly cameras: Readonly<Record<string, Seen>>;
  /** A camera flies: the host asks for frames until none does. */
  readonly flying: boolean;
  /** The mode's handles the camera shows, in scene coordinates. */
  readonly handles: readonly Handle[];
  /** What the mode waits for: an object picked, and in Resize and Edit shape only one; in Lay
   * row a module type in the document, then a roof face. */
  readonly asks?: "object" | "face" | "type";
  /** Each canvas's labels, by the host's name for it. */
  readonly labels: Readonly<Record<string, Labelled>>;
  /** The page's results (ADR 37); none where the host runs none. */
  readonly results?: Omit<State, "maps">;
  /** The time slider (ADR 35, #1003); none where the filter keeps no time, and for a viewer. */
  readonly time?: TimeShown;
  /** The stored weather of the time slider's instant, or a trial in its place (ADR 23). */
  readonly weather: WeatherShown;
}

export interface Parts {
  readonly mode: Mode;
  readonly modes: readonly Mode[];
  readonly camera: Seen["camera"];
  readonly cameras: Readonly<Record<string, Seen>>;
  readonly flying: boolean;
  readonly saving: Shell;
  readonly presses: Toggles;
  readonly shown: Shown;
  readonly picking: Picking;
  /** Where the gizmo stands; none outside Move and Rotate and without a selection. */
  readonly grip: Grip | undefined;
  readonly labels: Readonly<Record<string, Labelled>>;
  readonly results: Omit<State, "maps"> | undefined;
  readonly time: TimeShown | undefined;
  readonly weather: WeatherShown;
}

const PARTS: readonly (keyof Parts)[] = [
  "mode",
  "modes",
  "camera",
  "cameras",
  "flying",
  "saving",
  "presses",
  "shown",
  "picking",
  "grip",
  "labels",
  "results",
  "time",
  "weather",
];

/** Whether no part of `after` is another object than in `before`. */
const unchanged = (before: Parts, after: Parts): boolean =>
  PARTS.every((part) => after[part] === before[part]);

/** What `mode` waits for with `picking`'s selection: an object, one object, or Lay row's type
 * where the document has none, else its face. */
function asksOf(mode: Mode, picking: Picking, typed: boolean): View["asks"] {
  if (mode === "layRow") return layRowAsks(picking, typed);

  const { selection } = picking;
  const several = SINGLE.includes(mode) && selection.length > 1;

  return GRIPPED.includes(mode) && (selection.length === 0 || several) ? "object" : undefined;
}

/** What Lay row waits for: a module type where the document has none, else one roof face or
 * railing side. */
function layRowAsks({ inspected }: Picking, typed: boolean): View["asks"] {
  if (!typed) return "type";

  const kind = inspected[0]?.kind;

  return inspected.length === 1 && (kind === "face" || kind === "railing") ? undefined : "face";
}

function viewOf({
  mode,
  modes,
  camera,
  cameras,
  flying,
  saving,
  presses,
  shown,
  picking,
  grip,
  labels,
  results,
  time,
  weather,
}: Parts): View {
  const moved = grip && shown.offset ? movedBy(grip, shown.offset) : grip;
  const asks = asksOf(mode, picking, saving.types.length > 0);

  return {
    mode,
    modes,
    camera,
    cameras,
    flying,
    ...saving,
    ...presses,
    ...picking,
    ...shown,
    // A press waiting to lift a module ticks as a finger held does.
    holding: presses.holding || shown.waiting === true,
    handles: handlesOf(mode, moved, camera),
    labels,
    weather,
    ...(asks !== undefined && { asks }),
    ...(results !== undefined && { results }),
    ...(time !== undefined && { time }),
  };
}

/** The view state published: told to each listener whenever a part of it changed. */
export class Published {
  #parts: Parts;
  #view: View;
  readonly #listeners = new Set<(view: View) => void>();

  constructor(parts: Parts) {
    this.#parts = parts;
    this.#view = viewOf(parts);
  }

  get view(): View {
    return this.#view;
  }

  get parts(): Parts {
    return this.#parts;
  }

  /** Tells `listener` each new view state; the answer stops it. */
  subscribe(listener: (view: View) => void): () => void {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Publishes `parts` where a part of them changed. */
  publish(parts: Parts): void {
    if (unchanged(this.#parts, parts)) return;

    this.#parts = parts;
    this.#view = viewOf(parts);

    for (const listener of this.#listeners) listener(this.#view);
  }
}
