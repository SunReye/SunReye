// A results Worker (ADR 37, #999): `serve` on the Worker's own messages.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM's event. */
import type { ToWorker } from "./protocol.ts";
import { serve } from "./serve.ts";

serve({
  post: (message) => {
    postMessage(message);
  },
  listen: (heard) => {
    addEventListener("message", ({ data }: MessageEvent<ToWorker>) => {
      heard(data);
    });
  },
  yield: async () => {
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 0);
    });
  },
});
