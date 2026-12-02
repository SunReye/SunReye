// The page's results Workers in a browser (ADR 37, #999): each a module Worker on `worker.ts`.
// A Worker that dies tells the page so for the run it was last sent, which then stops waiting.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM's events and the maps' typed arrays. */
import type { Channel } from "./pool.ts";
import type { FromWorker } from "./protocol.ts";

export function spawn(): Channel {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  let generation = 0;
  let heard: ((message: FromWorker) => void) | undefined;

  worker.addEventListener("message", ({ data }: MessageEvent<FromWorker>) => {
    heard?.(data);
  });
  worker.addEventListener("error", ({ message }: ErrorEvent) => {
    heard?.({ kind: "failed", generation, message });
    heard?.({ kind: "done", generation, memory: 0 });
  });

  return {
    send: (message) => {
      if ("generation" in message) generation = message.generation;

      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a Worker, no window.
      worker.postMessage(message);
    },
    heard: (listener) => {
      heard = listener;
    },
    end: () => {
      worker.terminate();
    },
  };
}
