// The aerial image the editor draws (ADR 33), followed from the site's status: it is asked for
// again whenever the core's last fetch changes, and its object URL let go with it. Made in a
// component, which owns its effect.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's client. */
import type { Core } from "../api/core.ts";
import { refused } from "../feedback.ts";
import { SiteStatus } from "../site/status.svelte.ts";
import { lentAerial, loadKey, type Lent } from "./aerial.ts";

export class FollowedAerial {
  /** None while the core holds no image. */
  current = $state.raw<Lent>();

  /** Where the site context stands, followed while a load runs. */
  readonly status: SiteStatus;

  readonly #core: Core;

  constructor(core: Core) {
    this.#core = core;
    this.status = new SiteStatus(core);

    $effect(() => {
      const waiting = loadKey(this.status.site) === undefined;
      let live = true;
      let url: string | undefined;

      /** Takes the stored image, unless this look is over by the time it is there. */
      const take = async (): Promise<void> => {
        const lent = await lentAerial(core);

        if (live) {
          url = lent?.url;
          this.current = lent;
        } else if (lent !== undefined) URL.revokeObjectURL(lent.url);
      };

      if (!waiting) void take();

      return () => {
        live = false;

        if (url !== undefined) URL.revokeObjectURL(url);
      };
    });
  }

  /** "My house is here", the admin's alone as the site is: none for a viewer. */
  get here(): ((at: Readonly<{ x: number; z: number }>) => Promise<void>) | undefined {
    const { site } = this.status;

    if (site === undefined || "problem" in site) return undefined;

    return async (at) => {
      const answer = await this.#core.recentreSite(at);

      if ("problem" in answer) refused(answer);
      else this.status.site = answer;
    };
  }
}
