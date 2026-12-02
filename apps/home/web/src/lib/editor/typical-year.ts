// Home's year's run for the Ertrag level (ADR 37, #1000): the core's typical year as the run's
// weather at the rounded location, no horizon, cables, soiling or warranty yet, none of which the
// scene holds; without a year, the core's reason in the person's words. The browser fetches no
// weather of its own.
import type { YearRun } from "@sunreye/scene";
import type { Problem, TypicalYear } from "../api/core.ts";
import { problemText } from "../i18n/problems.ts";

/** The run the editor takes, or why there is none; `pending` where asking again will bring one. */
export type Ertrag = { readonly run: YearRun } | { readonly note: string; readonly pending?: true };

/** What of the core's typical year a run reads. */
type Read = Pick<TypicalYear, "latitude" | "longitude"> & { readonly weather: YearRun["weather"] };

export function ertragOf(year: Read | Problem): Ertrag {
  if ("problem" in year) {
    const note = problemText(year.problem);

    return year.problem === "typical-year.pending" ? { note, pending: true } : { note };
  }

  const { latitude, longitude, weather } = year;

  return { run: { latitude, longitude, weather } };
}

/** How long the year being made waits before it is asked again. */
const AGAIN = 60_000;

const NOTHING = (): void => {};

/** Asks `ask` for the year and tells `told` each answer, asking again after a wait while it is
 * made; the answer stops it. */
export function asking(
  ask: () => Promise<Read | Problem>,
  told: (ertrag: Ertrag) => void,
  after: (ms: number, then: () => void) => () => void,
): () => void {
  let stopped = false;
  let waiting = NOTHING;

  const once = async (): Promise<void> => {
    const ertrag = ertragOf(await ask());

    if (stopped) return;

    told(ertrag);

    if ("pending" in ertrag) waiting = after(AGAIN, () => void once());
  };

  void once();

  return () => {
    stopped = true;
    waiting();
  };
}
