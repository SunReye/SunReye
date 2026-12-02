// Home's year's run for the Ertrag level and the roof map (ADR 37, #1000, #1001): the core's
// typical year as the run's weather at the rounded location, no horizon, cables, soiling or
// warranty yet, none of which the scene holds; without a year, the core's reason in the person's
// words and as the map's note. The core refuses a viewer the year: a viewer runs no results. The
// browser fetches no weather of its own.
import type { MapNote } from "@sunreye/builder/editor";
import type { YearRun } from "@sunreye/scene";
import { createSubscriber } from "svelte/reactivity";
import type { Problem, TypicalYear } from "../api/core.ts";
import { problemText } from "../i18n/problems.ts";
import { m } from "../paraglide/messages.js";

/** The run the editor takes; or why there is none, `pending` where asking again will bring one;
 * or a viewer's, who runs none. */
export type Ertrag =
  | { readonly run: YearRun }
  | { readonly note: string; readonly map?: MapNote; readonly pending?: true }
  | { readonly viewer: true; readonly note: string };

/** What of the core's typical year a run reads. */
export type Read = Pick<TypicalYear, "latitude" | "longitude"> & {
  readonly weather: YearRun["weather"];
};

/** Where the plant's location is set. */
const LOCATION = "#/settings?group=plant";

/** The map's note for the core's `problem`; none for a refusal the map does not word. */
function mapNoteOf(problem: string): MapNote | undefined {
  if (problem === "location.none") return { kind: "location", href: LOCATION };

  if (problem === "typical-year.pending") return { kind: "pending" };

  return problem === "typical-year.archive" ? { kind: "archive" } : undefined;
}

export function ertragOf(year: Read | Problem): Ertrag {
  if (!("problem" in year)) {
    const { latitude, longitude, weather } = year;

    return { run: { latitude, longitude, weather } };
  }

  if (year.problem === "auth.forbidden") return { viewer: true, note: m.builder_ertrag_viewer() };

  const map = mapNoteOf(year.problem);
  const note = problemText(year.problem);

  if (map === undefined) return { note };

  return map.kind === "pending" ? { note, map, pending: true } : { note, map };
}

/** How long the year being made waits before it is asked again. */
const AGAIN = 60_000;

const NOTHING = (): void => {};

/** While `first` is a year being made, asks `ask` again after a wait and tells `told` each later
 * answer, until one is not made any more; the answer stops it. */
export function asking(
  first: Ertrag,
  ask: () => Promise<Read | Problem>,
  told: (ertrag: Ertrag) => void,
  after: (ms: number, then: () => void) => () => void,
): () => void {
  let stopped = false;
  let waiting = NOTHING;

  const wait = (ertrag: Ertrag): void => {
    if ("pending" in ertrag) waiting = after(AGAIN, () => void again());
  };

  const again = async (): Promise<void> => {
    const ertrag = ertragOf(await ask());

    if (stopped) return;

    told(ertrag);
    wait(ertrag);
  };

  wait(first);

  return () => {
    stopped = true;
    waiting();
  };
}

/** The first answer once the editor has loaded, then `asking`'s, followed while it is read.
 * Made in a `$derived` of what it follows, an older one's answers never show. */
export class Followed {
  #told: Ertrag | undefined;
  readonly #track: () => void;

  constructor(
    first: () => Promise<Ertrag>,
    ask: () => Promise<Read | Problem>,
    after: (ms: number, then: () => void) => () => void,
  ) {
    this.#track = createSubscriber((update) => {
      let stop = NOTHING;
      let gone = false;

      const tell = (ertrag: Ertrag): void => {
        this.#told = ertrag;
        update();
      };

      const follow = async (): Promise<void> => {
        const ertrag = await first();

        if (gone) return;

        tell(ertrag);
        stop = asking(ertrag, ask, tell, after);
      };

      void follow();

      return () => {
        gone = true;
        stop();
      };
    });
  }

  /** None before the first answer. */
  get current(): Ertrag | undefined {
    this.#track();

    return this.#told;
  }
}
