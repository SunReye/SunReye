// Results Workers on the test's own thread (#999): each serves the page through `serve` on an engine
// of its own, as a browser's Worker does, its messages crossing a microtask late. Between months
// it waits at the gate, which the test holds to edit while a run is under way.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the compiled WASM and the gate are driven. */
import type { Channel } from "../../../../../../packages/builder/src/results/pool.ts";
import type {
  FromWorker,
  ToWorker,
} from "../../../../../../packages/builder/src/results/protocol.ts";
import { serve } from "../../../../../../packages/builder/src/results/serve.ts";

/** Where Workers wait between months while the test holds it. */
export class Gate {
  #held: (() => void) | undefined;
  #waiting: (() => void)[] = [];

  /** Resolves once a Worker reaches the gate, which then holds every Worker until `open`. */
  hold(): Promise<void> {
    const { promise, resolve } = Promise.withResolvers<void>();

    this.#held = resolve;

    return promise;
  }

  open(): void {
    this.#held = undefined;

    for (const waiting of this.#waiting.splice(0)) waiting();
  }

  // fallow-ignore-next-line unused-class-member -- `local` hands it to each Worker as its yield.
  readonly pass = async (): Promise<void> => {
    const held = this.#held;

    if (held === undefined) return;

    const { promise, resolve } = Promise.withResolvers<void>();

    this.#waiting.push(resolve);
    held();
    await promise;
  };
}

/** Spawns a Worker on the test's thread, waiting at `gate` between months; `tap` sees each
 * message the Worker posts. */
export function local(gate = new Gate(), tap?: (message: FromWorker) => void): () => Channel {
  return () => {
    let page: ((message: FromWorker) => void) | undefined;
    let worker: ((message: ToWorker) => void) | undefined;

    serve({
      post: (message) => {
        tap?.(message);
        queueMicrotask(() => page?.(message));
      },
      listen: (heard) => {
        worker = heard;
      },
      yield: gate.pass,
    });

    return {
      send: (message) => {
        queueMicrotask(() => worker?.(message));
      },
      heard: (listener) => {
        page = listener;
      },
      end: () => {
        worker = undefined;
      },
    };
  };
}
