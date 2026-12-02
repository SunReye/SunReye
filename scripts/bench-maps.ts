/// <reference types="bun" />
// fallow-ignore-file coverage-gaps -- times the WASM build; run by hand with `bun run bench:maps`.
// The irradiance maps' benchmark in WASM (ADR 37, #997), outside the gate: the engine handle's
// maps of the large house, then of a Satteldach of rising width with a chimney every 5 m, over the
// pv proof's hourly year at Berlin, as `bun run bench:scene -- maps` runs them natively. It
// reports each scene's samples on faces and the median and longest of five runs, and judges
// none: the ceiling is a map within 2 s (ADR 37 *Speed*). Build the WASM first:
// `bun run --cwd packages/pv-wasm wasm`.

import { kind, send, wasm } from "../packages/pv-wasm/harness.ts";

const RUNS = 5;
const WIDTHS = [10, 20, 40, 80, 160, 320] as const;

/** Weather at a fixed step, as columns, as a map's run takes it. */
interface Steps {
  readonly start: number;
  readonly step: number;
  readonly ghi: readonly number[];
  readonly dni: readonly number[];
  readonly dhi: readonly number[];
  readonly temperature: readonly number[];
}

/** What the maps are run under. */
interface MapRun {
  readonly latitude: number;
  readonly longitude: number;
  readonly weather: Steps;
}

/** How long each run of a scene's maps took, sorted, and its samples on faces. */
interface Timed {
  readonly times: readonly number[];
  readonly on: number;
}

const text = (path: string): Promise<string> => Bun.file(new URL(path, import.meta.url)).text();

/** The proof's hourly year as a map's run, as the native benchmark's `map_run` reads it. */
async function proofYear(): Promise<MapRun> {
  const [, ...lines] = (await text("../crates/pv/fixtures/proof-weather.csv")).trim().split("\n");

  const samples = lines.map((line) => line.split(",").map(Number));

  const column = (k: number): number[] =>
    samples.map((sample: readonly number[]) => sample[k] ?? 0);

  return {
    latitude: 52.52,
    longitude: 13.38,
    weather: {
      start: samples[0]?.[0] ?? 0,
      step: 3600,
      ghi: column(1),
      dni: column(2),
      dhi: column(3),
      temperature: column(4),
    },
  };
}

/** A Satteldach `width` m wide, 10 m deep, with a chimney every 5 m on its south face. */
function roof(width: number): readonly object[] {
  const chimneys = Array.from({ length: Math.floor(width / 5) }, (_, at) => ({
    op: "add",
    object: { kind: "roofChimney" },
    place: { part: 2, face: 11, centre: [at * 5 + 2.5, 7.5] },
  }));

  return [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [0, 0],
      width,
      depth: 10,
      eaveHeight: 3,
      top: 7,
    },
    ...chimneys,
  ];
}

/** The milliseconds of each run of an engine's maps, and the samples on its faces. */
function timed(engine: number, run: string): Timed {
  const times: number[] = [];
  let on = 0;

  for (let at = 0; at < RUNS; at += 1) {
    const start = performance.now();
    const reply = send(wasm.engine_maps, engine, run);

    times.push(performance.now() - start);

    if (kind(reply)[0] !== "ok") throw new Error(`the maps: ${JSON.stringify(reply.header)}`);

    on = new Float32Array(reply.payload.slice().buffer).filter(
      (value) => !Number.isNaN(value),
    ).length;
  }

  return { times: times.toSorted((a, b) => a - b), on };
}

function report(label: string, { times, on }: Timed): void {
  const median = times[Math.floor(times.length / 2)] ?? 0;
  const worst = times.at(-1) ?? 0;
  const name = `${label}, ${String(on)}`.padEnd(24);

  console.log(`${name}${median.toFixed(0).padStart(10)}${worst.toFixed(0).padStart(10)}`);
}

const run = JSON.stringify(await proofYear());

console.log(`Irradiance maps in WASM, the proof's hourly year: ${String(RUNS)} runs a row, ms.`);

console.log(`${"".padEnd(24)}${"median".padStart(10)}${"worst".padStart(10)}`);

const house = wasm.engine_open();

const document = await text("../crates/scene/benches/operations/house.json");

if (kind(send(wasm.engine_load, house, document))[0] !== "ok") throw new Error("the house");

report("maps: house", timed(house, run));

for (const width of WIDTHS) {
  const engine = wasm.engine_open();

  for (const step of roof(width)) {
    if (kind(send(wasm.engine_apply, engine, JSON.stringify(step)))[0] !== "ok")
      throw new Error(`the roof ${String(width)}: ${JSON.stringify(step)}`);
  }

  report(`maps: ${String(width)} m`, timed(engine, run));
}
