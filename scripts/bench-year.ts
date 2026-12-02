/// <reference types="bun" />
// fallow-ignore-file coverage-gaps -- a profile, read by a person; run by hand with `bun run bench:year`.
// The year's run's profile (ADR 37, #996, #998), outside the gate: the native half
// (`crates/scene/benches/year`), which writes what it ran, then the same rows through the
// release WASM build's engine handle, as the browser calls them. It reports times and judges
// none. `bun run bench:year <word>…` runs only the rows whose names hold one of the words, in
// both halves: `bun run bench:year maps`, `bun run bench:year "input 1"`.

import type { Reply } from "../packages/pv-wasm/harness.ts";

const root = new URL("../", import.meta.url).pathname;
const SAMPLES = 3;
const words = process.argv.slice(2);

/** Whether the row `name` was asked for: every row without a word. */
const wanted = (name: string) => words.length === 0 || words.some((word) => name.includes(word));

function sh(command: readonly string[]): void {
  const { exitCode } = Bun.spawnSync([...command], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });

  if (exitCode !== 0) throw new Error(`${command.join(" ")} failed`);
}

sh(["cargo", "bench", "--locked", "-p", "sunreye-scene", "--bench", "year", "--", ...words]);

sh(["bun", "run", "--cwd", "packages/pv-wasm", "wasm"]);

// Loaded once built: the harness instantiates the WASM as it loads.
const { frame, send, wasm } = await import("../packages/pv-wasm/harness.ts");

const read = (name: string) => Bun.file(`${root}target/bench/${name}`).text();
const plant = await Bun.file(`${root}crates/scene/benches/year/plant.json`).text();
const clear = await read("year-clear.json");
const dull = await read("year-overcast.json");
const cabled = await read("year-cabled.json");
const soiled = await read("year-soiled.json");
const shed = await read("shed.json");
const limited = await read("plant-limited.json");

/** An engine on `document`. */
function opened(document = plant): number {
  const engine = wasm.engine_open();

  send(wasm.engine_load, engine, document);

  return engine;
}

/** An engine on the plant, its strings moved onto inverter 9: no MPPT limits, no AC side. */
function unlimited(): number {
  const engine = opened();

  for (const id of [67, 68, 69]) {
    send(
      wasm.engine_apply,
      engine,
      JSON.stringify({ op: "set", ids: [id], property: "device", value: 9 }),
    );
  }

  return engine;
}

/** The time `engine` takes to answer `run`, in ms. */
function timed(engine: number, run: string): number {
  const start = performance.now();

  send(wasm.engine_year, engine, run);

  return performance.now() - start;
}

/** `engine` answering `run`, untimed: what it keeps of it. */
function answered(engine: number, run: string): void {
  send(wasm.engine_year, engine, run);
}

/** The first id a reply's answer made. */
function made({ header }: Reply): number {
  const answer: unknown = header instanceof Object && "ok" in header ? header.ok : undefined;
  const created: unknown = answer instanceof Object && "created" in answer ? answer.created : [];
  const first: unknown = Array.isArray(created) ? created[0] : undefined;

  if (!Number.isSafeInteger(first)) throw new TypeError("the step made nothing");

  return Number(first);
}

function row(name: string, times: readonly number[]): void {
  const sorted = times.toSorted((a, b) => a - b);
  const [median, worst] = [sorted[Math.floor(sorted.length / 2)] ?? 0, sorted.at(-1) ?? 0];

  console.log(
    `${name.padEnd(40)}${median.toFixed(1).padStart(12)}${worst.toFixed(1).padStart(12)}`,
  );
}

const samples = (time: (sample: number) => number) =>
  Array.from({ length: SAMPLES }, (_, sample) => time(sample));

/** Runs alternating between `first` and `second` on `engine`, which keeps the table and no
 * unit's year: each run of one follows a run of the other. */
function alternating(engine: number, first: string, second: string): readonly number[][] {
  const times: [number[], number[]] = [[], []];

  answered(engine, second);

  for (let sample = 0; sample < SAMPLES; sample += 1) {
    times[0].push(timed(engine, first));
    times[1].push(timed(engine, second));
  }

  return times;
}

/** `engine`, which answered the clear year, timed after `step` applied, undone and redone in
 * turn, each a minimal edit; then left as it was. */
function edited(engine: number, step: Step): readonly number[] {
  send(wasm.engine_apply, engine, JSON.stringify(step));

  const times = samples((sample) => {
    if (sample > 0) frame((sample % 2 === 1 ? wasm.engine_undo : wasm.engine_redo)(engine));

    return timed(engine, clear);
  });

  if (SAMPLES % 2 === 1) {
    frame(wasm.engine_undo(engine));
    answered(engine, clear);
  }

  return times;
}

/** `engine`, which answered the clear year, timed answering `changed` and it in turn; then left
 * as it was. */
function changed(engine: number, run: string): readonly number[] {
  const times = samples((sample) => timed(engine, sample % 2 === 0 ? run : clear));

  if (SAMPLES % 2 === 1) answered(engine, clear);

  return times;
}

/** `engine`, which answered the clear year on the plant, timed on `document` and the plant in
 * turn, each loaded; then left as it was. */
function reloaded(engine: number, document: string): readonly number[] {
  const times = samples((sample) => {
    send(wasm.engine_load, engine, sample % 2 === 0 ? document : plant);

    return timed(engine, clear);
  });

  if (SAMPLES % 2 === 1) {
    send(wasm.engine_load, engine, plant);
    answered(engine, clear);
  }

  return times;
}

/** An edit to one element: moved by an offset in metres, or unwired. */
interface Step {
  readonly op: "move" | "unwire";
  readonly ids: readonly number[];
  readonly offset?: readonly [number, number];
}

const move = (id: number, offset: readonly [number, number]): Step => ({
  op: "move",
  ids: [id],
  offset,
});

const unwire = (id: number): Step => ({ op: "unwire", ids: [id] });

// Module 49 is on input 2, alone in its string; module 35 on input 1, which has two strings in
// parallel; 18 is the pole, which both inputs see.
const edits: readonly (readonly [string, Step])[] = [
  ["year: after a module moved, input 2", move(49, [1.5, 0])],
  ["year: after a module unwired, input 2", unwire(49)],
  ["year: after a module unwired, input 1", unwire(35)],
  ["year: after the pole moved, both", move(18, [0.4, 0])],
];

const shedRow = "year: after the shed moved, input 1";

/** Each row's name and how it is timed, on the one warmed engine the edits share. */
const warmed: readonly (readonly [string, (engine: number) => readonly number[]])[] = [
  ["year: after nothing changed", (engine) => samples(() => timed(engine, clear))],
  ...edits.map(([name, step]) => [name, (engine: number) => edited(engine, step)] as const),
  [
    shedRow,
    (engine) => {
      const id = made(send(wasm.engine_apply, engine, shed));

      answered(engine, clear);

      const times = edited(engine, move(id, [1, 0]));

      frame(wasm.engine_undo(engine));
      answered(engine, clear);

      return times;
    },
  ],
  ["year: after a DC cable changed", (engine) => changed(engine, cabled)],
  ["year: after soiling changed", (engine) => changed(engine, soiled)],
  ["year: after the input limit changed", (engine) => reloaded(engine, limited)],
];

console.log(`\nThe year's run on the profile's plant, in WASM: ${SAMPLES} samples, in ms.`);

console.log(`${"".padEnd(40)}${"median".padStart(12)}${"worst".padStart(12)}`);

if (wanted("year: nothing kept")) {
  row(
    "year: nothing kept",
    samples(() => timed(opened(), clear)),
  );
}

if (wanted("year: table kept") || wanted("year: table kept, overcast")) {
  const [kept = [], overcast = []] = alternating(opened(), clear, dull);

  row("year: table kept", kept);
  row("year: table kept, overcast", overcast);
}

if (wanted("year: table kept, no limits")) {
  row("year: table kept, no limits", alternating(unlimited(), clear, dull)[0] ?? []);
}

const asked = warmed.filter(([name]) => wanted(name));

if (asked.length > 0) {
  const engine = opened();

  answered(engine, clear);

  for (const [name, time] of asked) row(name, time(engine));
}

if (wanted("maps: the roof faces")) {
  row(
    "maps: the roof faces",
    samples(() => {
      const engine = opened();
      const start = performance.now();

      send(wasm.engine_maps, engine, clear);

      return performance.now() - start;
    }),
  );
}
