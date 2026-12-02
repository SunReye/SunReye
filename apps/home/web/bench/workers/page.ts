// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// The year's run over Web Workers in a real browser (ADR 37, #999): the page's pool on the
// profile's plant, at each count of Workers asked, the rows of `bun run bench:year` that the
// Workers can cut. Each row's time runs from the call to the merged answer. Driven by
// `scripts/bench-workers.ts`, which reads `window.measured`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine and the pool are driven. */
/* oxlint-disable no-await-in-loop -- each sample runs alone, one after another. */
import {
  openEngine,
  type Engine,
  type Neighbour,
  type Operation,
  type ProfileLimits,
} from "../../../../../packages/scene/index.js";
import { cut } from "../../../../../packages/builder/src/results/months.ts";
import { Pool } from "../../../../../packages/builder/src/results/pool.ts";
import { withCap } from "./cap.ts";
import { coldRows } from "./cold.ts";
import { opened } from "./opened.ts";
import { spawn } from "./spawn.ts";
import { operationOf, runOf } from "./parse.ts";

export interface Row {
  readonly workers: number;
  readonly name: string;
  readonly times: readonly number[];
  /** The Workers' WASM memories after the row, and the page's engine's, in bytes. */
  readonly memory: number;
  /** A cold row's parts that traced the shading table themselves. */
  readonly traced?: number;
}

declare global {
  interface Window {
    measured?: readonly Row[];
    failed?: string;
  }
}

const SAMPLES = 3;

/** The profile's plant has no neighbours and no inverter without a type. */
const AROUND: readonly Neighbour[] = [];
const LIMITS: Readonly<Record<number, ProfileLimits>> = {};
const ask = new URLSearchParams(location.search);
const counts = (ask.get("workers") ?? "1,2,4,8,12").split(",").map(Number);
const words = ask.getAll("row");
const wanted = (name: string) => words.length === 0 || words.some((word) => name.includes(word));

const text = async (path: string) => (await fetch(path)).text();
const plant = await text("plant.json");
const clearRun = runOf(await text("year-clear.json"));
const clear = cut(clearRun);
const cabled = cut(runOf(await text("year-cabled.json")));
const soiled = cut(runOf(await text("year-soiled.json")));
const shed = await text("shed.json");
const limited = await text("plant-limited.json");
const wasm = new Uint8Array(await (await fetch("pv.wasm")).arrayBuffer());
const module = await WebAssembly.compile(wasm);
const instance = await WebAssembly.instantiate(module);
const main = openEngine(instance.exports);
const mainMemory = instance.exports["memory"];

const lit = clearRun.weather;

/** The bytes the page's engine's WASM memory holds. */
const pageMemory = () =>
  mainMemory instanceof WebAssembly.Memory ? mainMemory.buffer.byteLength : 0;

/** The page's engine's document after `step`. */
function edited(step: (engine: Engine) => void): string {
  step(main);

  const document = main.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** The time from the call to the merged year. */
async function timed(pool: Pool, run: readonly string[]): Promise<number> {
  const start = performance.now();
  const ran = await pool.year(run, lit);

  if (ran === undefined || !("parts" in ran)) throw new Error("a sample did not run");

  const merged = main.mergeYears(ran.parts);

  if ("refused" in merged) throw new Error(merged.refused.code);

  return performance.now() - start;
}

const apply = (operation: Operation) =>
  edited((engine) => {
    const answer = engine.apply(operation);

    if ("refused" in answer) throw new Error(answer.refused.code);
  });

/** An edit's runs on `pool`, which answered the clear year: applied, undone and redone, each a
 * minimal edit, then undone and answered again. */
async function editRow(pool: Pool, operation: Operation): Promise<number[]> {
  const times: number[] = [];

  pool.scene(apply(operation), AROUND, LIMITS);
  times.push(await timed(pool, clear));

  for (let sample = 1; sample < SAMPLES; sample += 1) {
    pool.scene(
      edited((engine) => {
        if (sample % 2 === 1) engine.undo();
        else engine.redo();
      }),
      AROUND,
      LIMITS,
    );
    times.push(await timed(pool, clear));
  }

  pool.scene(
    edited((engine) => {
      engine.undo();
    }),
    AROUND,
    LIMITS,
  );
  await timed(pool, clear);

  return times;
}

/** A changed run's runs on `pool`: it and the clear year in turn, then the clear year. */
async function changedRow(pool: Pool, run: readonly string[]): Promise<number[]> {
  const times: number[] = [];

  for (let sample = 0; sample < SAMPLES; sample += 1)
    times.push(await timed(pool, sample % 2 === 0 ? run : clear));

  await timed(pool, clear);

  return times;
}

const rows: Row[] = [];

type Recorded = (name: string, times: readonly number[], pool: Pool) => void;

/** Each sample on a fresh pool, so no Worker keeps a month. */
async function nothingKept(workers: number, row: Recorded): Promise<void> {
  const times: number[] = [];
  let last: Pool | undefined;

  for (let sample = 0; sample < SAMPLES; sample += 1) {
    last?.end();
    last = new Pool(module, workers, spawn);
    last.scene(plant, AROUND, LIMITS);
    times.push(await timed(last, clear));
  }

  if (last !== undefined) row("year: nothing kept", times, last);

  last?.end();
}

/** The shed added, its year run, then moved and back. */
async function shedRow(pool: Pool, row: Recorded): Promise<void> {
  const answer = main.apply(operationOf(shed));

  if ("refused" in answer) throw new Error(answer.refused.code);

  const [id = 0] = answer.created;

  pool.scene(
    edited(() => {}),
    AROUND,
    LIMITS,
  );
  await timed(pool, clear);
  row(
    "year: after the shed moved, input 1",
    await editRow(pool, { op: "move", ids: [id], offset: [1, 0] }),
    pool,
  );
  pool.scene(
    edited((engine) => {
      engine.undo();
    }),
    AROUND,
    LIMITS,
  );
  await timed(pool, clear);
}

/** The scene with an input's limit and without, in turn. */
async function limitRow(pool: Pool, row: Recorded): Promise<void> {
  const times: number[] = [];

  for (let sample = 0; sample < SAMPLES; sample += 1) {
    pool.scene(sample % 2 === 0 ? limited : plant, AROUND, LIMITS);
    times.push(await timed(pool, clear));
  }

  pool.scene(plant, AROUND, LIMITS);
  await timed(pool, clear);
  row("year: after the input limit changed", times, pool);
}

const EDITS: readonly (readonly [string, Operation])[] = [
  ["year: after a module moved, input 2", { op: "move", ids: [49], offset: [1.5, 0] }],
  ["year: after a module unwired, input 1", { op: "unwire", ids: [35] }],
  ["year: after the pole moved, both", { op: "move", ids: [18], offset: [0.4, 0] }],
];

/** The rows on one warmed pool, each by the word that asks for it. */
const WARMED: readonly (readonly [string, (pool: Pool, row: Recorded) => Promise<void>])[] = [
  ...EDITS.map(
    ([name, operation]) =>
      [
        name,
        async (pool: Pool, row: Recorded) => {
          row(name, await editRow(pool, operation), pool);
        },
      ] as const,
  ),
  ["shed", shedRow],
  [
    "cable",
    async (pool, row) => {
      row("year: after a DC cable changed", await changedRow(pool, cabled), pool);
    },
  ],
  [
    "soiling",
    async (pool, row) => {
      row("year: after soiling changed", await changedRow(pool, soiled), pool);
    },
  ],
  ["limit", limitRow],
];

async function measure(workers: number): Promise<void> {
  const row: Recorded = (name, times, pool) => {
    rows.push({ workers, name, times, memory: pool.memory + pageMemory() });
  };

  if (wanted("nothing kept")) await nothingKept(workers, row);

  const pool = new Pool(module, workers, spawn);

  main.load(plant);
  pool.scene(plant, AROUND, LIMITS);
  await timed(pool, clear);

  for (const [, run] of WARMED.filter(([asked]) => wanted(asked))) await run(pool, row);

  pool.end();

  if (wanted("cold")) {
    main.load(plant);
    await cold(workers, plant, ["", SAMPLES]);
  }

  if (wanted("opened")) await openedRow(workers);
}

/** Sessions opened on what IndexedDB kept; the row's memory is what IndexedDB holds. */
async function openedRow(workers: number): Promise<void> {
  const opening = { module, wasm, spawn, main, plant, run: clearRun };
  const { times, bytes } = await opened(workers, SAMPLES, opening);

  rows.push({ workers, name: "year: opened on what was kept (MiB stored)", times, memory: bytes });
}

/** Sessions with nothing kept on `document`, the page's engine on it. */
async function cold(workers: number, document: string, sampled: readonly [string, number]) {
  const opening = { module, spawn, main, document, run: clearRun };

  rows.push(...(await coldRows(workers, sampled, opening, pageMemory)));
}

/** One session with nothing kept beside #991's cap, asked by name alone: it takes minutes. */
async function cap(workers: number): Promise<void> {
  main.load(plant);
  await cold(workers, withCap(main), [", 512 more modules", 1]);
}

try {
  for (const workers of counts) {
    if (words.includes("512")) await cap(workers);
    else await measure(workers);
  }

  window.measured = rows;
} catch (error) {
  window.failed = String(error);
}
