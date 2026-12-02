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

/** What the core answers of the site; an admin's read, so a viewer has a problem. Made in a
 * component, which owns its polling. */
export class SiteStatus {
  /** None until the first answer. */
  site = $state.raw<Site | Problem>();

  readonly #core: Pick<Core, "site">;

  constructor(core: Pick<Core, "site">, after: After = TIMER) {
    this.#core = core;
    void this.read();

    $effect(() => {
      const { site } = this;
      const waiting = site !== undefined && !("problem" in site) && site.load.state === "running";

      return waiting ? after(POLL_MS, () => void this.read()) : NOTHING;
    });
  }

  async read(): Promise<void> {
    this.site = await this.#core.site();
  }
}
