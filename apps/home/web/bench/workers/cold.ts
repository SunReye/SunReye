// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// A session with nothing kept (ADR 37, #1009), through the page's results service as a page
// drives it: the scene, an instant and a year's run handed at once, timed to the first instant
// (the shading table's first trace) and to the merged year. Its memory is every Worker's WASM
// memory as each last told it, the one that answers the instant included.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine and the WASM are driven. */
import type { Engine, Instant, YearRun } from "../../../../../packages/scene/index.js";
import type { Channel } from "../../../../../packages/builder/src/results/pool.ts";
import { Results, type Timers } from "../../../../../packages/builder/src/entries/results.ts";
import type { Row } from "./page.ts";

export interface ColdSession {
  readonly module: WebAssembly.Module;
  readonly spawn: () => Channel;
  /** The page's engine, on the scene of `document`. */
  readonly main: Engine;
  readonly document: string;
  readonly run: YearRun;
}

interface Cold {
  /** From the scene to the first instant's answer, in ms. */
  readonly instant: number;
  /** From the scene to the year's answer, in ms. */
  readonly year: number;
  /** The Workers' WASM memories, in bytes. */
  readonly memory: number;
  /** How many of the year's parts traced the shading table themselves. */
  readonly traced: number;
}

/** A midsummer noon at the run's place. */
const noon = ({ latitude, longitude }: YearRun): Instant => ({
  latitude,
  longitude,
  unix: Date.UTC(2026, 5, 21, 11) / 1000,
  ghi: 800,
  dni: 700,
  dhi: 120,
  temperature: 25,
});

/** No pause before a year's run. */
const clock: Timers = {
  after: (_, then) => {
    const timer = setTimeout(then, 0);

    return () => {
      clearTimeout(timer);
    };
  },
};

/** Workers from `spawn` whose messages are read for their memory and for parts that traced. */
function tapping(spawn: () => Channel) {
  const memories: number[] = [];
  let traced = 0;

  const tapped = (): Channel => {
    const channel = spawn();
    const at = memories.push(0) - 1;

    return {
      ...channel,
      heard: (listener) => {
        channel.heard((message) => {
          if ("memory" in message && message.memory > 0) memories[at] = message.memory;

          if (message.kind === "part" && message.part.text.includes('"traced":true')) traced += 1;

          listener(message);
        });
      },
    };
  };

  return {
    tapped,
    memory: () => memories.reduce((sum, bytes) => sum + bytes, 0),
    traced: () => traced,
  };
}

/** One session of `workers` Workers and the one beside them, from nothing kept to its year. */
async function cold(workers: number, opening: ColdSession): Promise<Cold> {
  const { module, spawn, main, document, run } = opening;
  const tap = tapping(spawn);

  const results = new Results({
    module,
    workers,
    spawn: tap.tapped,
    merge: (parts, warranty) => main.mergeYears(parts, warranty),
    clock,
    pause: 0,
  });

  const start = performance.now();
  const instant = Promise.withResolvers<number>();
  const year = Promise.withResolvers<number>();

  results.listen((state) => {
    if (state.failed !== undefined) year.reject(new Error(state.failed));

    if (state.instant !== undefined) instant.resolve(performance.now() - start);

    if (state.year !== undefined) year.resolve(performance.now() - start);
  });
  results.at(noon(run));
  results.run(run);
  results.scene(document, [], {});

  const took = { instant: await instant.promise, year: await year.promise };

  // The instant's Worker tells its memory with each answer: one more, after the year.
  results.at(noon(run));
  await new Promise((resolve) => {
    setTimeout(resolve, 200);
  });
  results.end();

  return { ...took, memory: tap.memory(), traced: tap.traced() };
}

/** `samples` sessions with nothing kept, as two rows named with `where`: to the first instant,
 * the shading table's first trace, and to the year. `page` is the page's engine's memory. */
export async function coldRows(
  workers: number,
  [where, samples]: readonly [string, number],
  opening: ColdSession,
  page: () => number,
): Promise<readonly Row[]> {
  const instants: number[] = [];
  const years: number[] = [];
  let last: Cold | undefined;

  for (let sample = 0; sample < samples; sample += 1) {
    // oxlint-disable-next-line no-await-in-loop -- each session runs alone.
    last = await cold(workers, opening);
    instants.push(last.instant);
    years.push(last.year);
  }

  const told = { workers, memory: (last?.memory ?? 0) + page(), traced: last?.traced ?? 0 };

  return [
    { ...told, name: `cold${where}: the first instant`, times: instants },
    { ...told, name: `cold${where}: the year`, times: years },
  ];
}
