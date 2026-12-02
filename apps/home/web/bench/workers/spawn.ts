// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// The benchmark's results Workers: the bundled `worker.js` beside the page.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM's events. */
import type { Channel } from "../../../../../packages/builder/src/results/pool.ts";
import type { FromWorker } from "../../../../../packages/builder/src/results/protocol.ts";

export const spawn = (): Channel => {
  const worker = new Worker("worker.js", { type: "module" });

  return {
    send: (message) => {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a Worker, no window.
      worker.postMessage(message);
    },
    heard: (listener) => {
      worker.addEventListener("message", ({ data }: MessageEvent<FromWorker>) => {
        listener(data);
      });
    },
    end: () => {
      worker.terminate();
    },
  };
};
