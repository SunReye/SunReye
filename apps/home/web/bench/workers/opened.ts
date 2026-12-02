// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// A session opened on what the session before kept (ADR 37, #999), through the page's results
// service and this browser's real IndexedDB: the first session runs the year with nothing kept
// and stores its layers, the next times its year from the scene to the answer.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine and the WASM are driven. */
import type { Engine, YearRun } from "../../../../../packages/scene/index.js";
import type { Channel } from "../../../../../packages/builder/src/results/pool.ts";
import {
  Layers,
  Results,
  buildOf,
  indexedStore,
  type Store,
} from "../../../../../packages/builder/src/entries/results.ts";

export interface Opening {
  readonly module: WebAssembly.Module;
  readonly wasm: Uint8Array<ArrayBuffer>;
  readonly spawn: () => Channel;
  readonly main: Engine;
  readonly plant: string;
  readonly run: YearRun;
}

/** One session to its year's answer and its layers stored; how long the year took, in ms. */
async function session(workers: number, layers: Layers, opening: Opening): Promise<number> {
  const { module, spawn, main, plant, run } = opening;

  const results = new Results({
    module,
    workers,
    spawn,
    merge: (parts, warranty) => main.mergeYears(parts, warranty),
    clock: {
      after: (_, then) => {
        const timer = setTimeout(then, 0);

        return () => {
          clearTimeout(timer);
        };
      },
    },
    pause: 0,
    layers,
  });

  const start = performance.now();
  const { promise, resolve } = Promise.withResolvers<number>();

  results.listen((state) => {
    if (state.year !== undefined) resolve(performance.now() - start);
  });
  results.run(run);
  results.scene(plant, [], {});

  const took = await promise;

  await results.kept;
  results.end();

  return took;
}

/** How many bytes `store` holds. */
async function stored(store: Store): Promise<number> {
  const sizes = await Promise.all(
    (await store.keys()).map(async (key) => (await store.read(key))?.length ?? 0),
  );

  return sizes.reduce((sum, size) => sum + size, 0);
}

/** The year with nothing kept, then each of `samples` sessions opened on what it kept: their
 * times, and the bytes IndexedDB holds. */
export async function opened(
  workers: number,
  samples: number,
  opening: Opening,
): Promise<{ readonly times: readonly number[]; readonly bytes: number }> {
  const store = await indexedStore();

  if (store === undefined) throw new Error("this browser has no IndexedDB");

  opening.main.load(opening.plant);

  const layers = new Layers(store, await buildOf(opening.wasm));
  const times: number[] = [];

  await session(workers, layers, opening);

  for (let sample = 0; sample < samples; sample += 1)
    // oxlint-disable-next-line no-await-in-loop -- each session opens alone.
    times.push(await session(workers, layers, opening));

  return { times, bytes: await stored(store) };
}
