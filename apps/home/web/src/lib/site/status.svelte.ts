/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's answers are generated, mutable types. */
// Where the site context stands, read from the core and asked again while a load runs (ADR 33):
// the load is the core's job and outlives the dialog, so what shows is always the core's say.
import type { Core, Problem } from "../api/core.ts";
import type { Site } from "../api/site.ts";

/** The site is read again this often while a load runs. */
const POLL_MS = 1000;

/** Calls `then` after `ms`; the answer cancels it. */
export type After = (ms: number, then: () => void) => () => void;

/** Nothing waits, so nothing is cancelled. */
const NOTHING = (): void => {
  // No read is waited on.
};

const TIMER: After = (ms, then) => {
  const timer = setTimeout(then, ms);

  return () => {
    clearTimeout(timer);
  };
};

/** A load runs in what the core answered. */
const running = (site: Site | Problem | undefined): boolean =>
  site !== undefined && !("problem" in site) && site.load.state === "running";

/** What the core answers of the site; an admin's read, so a viewer has a problem. Made in a
 * component, which owns its polling. */
export class SiteStatus {
  /** None until the first answer. */
  site = $state.raw<Site | Problem>();

  /** How many loads the reads have seen end well: a dialog opened at one count closes at the next. */
  ended = $state(0);

  readonly #core: Pick<Core, "site">;

  constructor(core: Pick<Core, "site">, after: After = TIMER) {
    this.#core = core;
    void this.read();

    $effect(() => {
      return running(this.site) ? after(POLL_MS, () => void this.read()) : NOTHING;
    });
  }

  async read(): Promise<void> {
    const was = this.site;
    const now = await this.#core.site();

    this.site = now;

    // A failed load stays up with its reason; only one that ended well closes the dialog.
    if (running(was) && !("problem" in now) && now.load.state === "idle") this.ended += 1;
  }
}
