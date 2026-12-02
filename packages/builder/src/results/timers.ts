// The page's time as the results read it (ADR 37): the host's timers, which a test fakes.
import type { Timers } from "./service.ts";

export const browserTimers: Timers = {
  after: (ms, then) => {
    const timer = setTimeout(then, ms);

    return () => {
      clearTimeout(timer);
    };
  },
};
