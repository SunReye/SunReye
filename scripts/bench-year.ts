/// <reference types="bun" />
// fallow-ignore-file coverage-gaps -- a profile, read by a person; run by hand with `bun run bench:year`.
// The year's run's profile (ADR 37, #996), outside the gate: the native half
// (`crates/scene/benches/year`), which writes the runs it timed, then the same runs through the
// release WASM build's engine handle, as the browser calls them, and the roof faces' irradiance
// maps over the same year (#997). It reports times and judges none. `bun run bench:year maps`
// times the maps alone.

const root = new URL("../", import.meta.url).pathname;
const SAMPLES = 5;

function sh(command: readonly string[]): void {
  const { exitCode } = Bun.spawnSync([...command], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });

  if (exitCode !== 0) throw new Error(`${command.join(" ")} failed`);
}

const plant = await Bun.file(`${root}crates/scene/benches/year/plant.json`).text();

/** An engine on the profile's plant, its strings moved onto inverter 9 where `unlimited`. */
function opened(unlimited: boolean): number {
  const engine = wasm.engine_open();

  send(wasm.engine_load, engine, plant);

  if (!unlimited) return engine;

  for (const id of [67, 68, 69]) {
    send(
      wasm.engine_apply,
      engine,
      JSON.stringify({ op: "set", ids: [id], property: "device", value: 9 }),
    );
  }

  return engine;
}

/** The median and longest of `SAMPLES` runs of `run`, each after a fresh `before`, in ms. */
function timed(before: () => number, run: (engine: number) => void): readonly [number, number] {
  const times: number[] = [];

  for (let sample = 0; sample < SAMPLES; sample += 1) {
    const engine = before();
    const start = performance.now();

    run(engine);

    times.push(performance.now() - start);
  }

  times.sort((a, b) => a - b);

  return [times[Math.floor(times.length / 2)] ?? 0, times.at(-1) ?? 0];
}

function row(name: string, [median, worst]: readonly [number, number]): void {
  console.log(
    `${name.padEnd(36)}${median.toFixed(1).padStart(12)}${worst.toFixed(1).padStart(12)}`,
  );
}

const mapsOnly = process.argv.includes("maps");

sh([
  "cargo",
  "bench",
  "--locked",
  "-p",
  "sunreye-scene",
  "--bench",
  "year",
  ...(mapsOnly ? ["--", "maps"] : []),
]);

sh(["bun", "run", "--cwd", "packages/pv-wasm", "wasm"]);

// Loaded once built: the harness instantiates the WASM as it loads.
const { send, wasm } = await import("../packages/pv-wasm/harness.ts");

const clear = await Bun.file(`${root}target/bench/year-clear.json`).text();
const dull = await Bun.file(`${root}target/bench/year-overcast.json`).text();

const year = (run: string) => (engine: number) => {
  send(wasm.engine_year, engine, run);
};

/** `run` given `json`, a JSON value, under `key`, as a year's run is given soiling or cables. */
function given(run: string, key: string, json: string): string {
  // The run is one JSON object: its last brace closes it.
  return `${run.trimEnd().slice(0, -1)},${JSON.stringify(key)}:${json}}`;
}

const cabled = (length: number) =>
  given(clear, "cables", JSON.stringify({ dc: { "67": { length, crossSection: 4 } } }));

const soiled = (percent: number) => given(clear, "soiling", String(percent));

// What the native half writes that operations cannot make: the plant with its shed, the shed's
// id, and the plant with its inputs limited.
const sheltered = await Bun.file(`${root}target/bench/plant-shed.json`).text();
const shed = Number(await Bun.file(`${root}target/bench/shed-id.txt`).text());
const limited = await Bun.file(`${root}target/bench/plant-limited.json`).text();

/** An engine on `document` after it answered `run`, then took `steps` (#998). */
const after =
  (run: string, steps: readonly object[] = [], document = plant) =>
  (): number => {
    const engine = wasm.engine_open();

    send(wasm.engine_load, engine, document);
    year(run)(engine);

    for (const step of steps) send(wasm.engine_apply, engine, JSON.stringify(step));

    return engine;
  };

/** An engine on the plant, its strings moved onto inverter 9, after it answered `run`. */
const unlimited = (run: string) => (): number => {
  const engine = opened(true);

  year(run)(engine);

  return engine;
};

/** An engine after it answered `run`, then `document` loaded into it, as a changed inverter
 * type. */
const reloaded = (run: string, document: string) => (): number => {
  const engine = after(run)();

  send(wasm.engine_load, engine, document);

  return engine;
};

const maps = (engine: number) => {
  send(wasm.engine_maps, engine, clear);
};

const move = (id: number, offset: readonly [number, number]) => ({
  op: "move",
  ids: [id],
  offset,
});

const unwire = (id: number) => ({ op: "unwire", ids: [id] });

// Each "after" row follows an answer to the clear year and one edit; the table kept rows follow
// an answer to another weather, which keeps the table and no unit's year. Module 49 is on input
// 2, alone in its string; module 35 on input 1, which has two strings in parallel.
const years: readonly (readonly [string, () => number, (engine: number) => void])[] = [
  ["year: nothing kept", () => opened(false), year(clear)],
  ["year: table kept", after(dull), year(clear)],
  ["year: table kept, overcast", after(clear), year(dull)],
  ["year: table kept, no limits", unlimited(dull), year(clear)],
  ["year: after a module moved, input 2", after(clear, [move(49, [1.5, 0])]), year(clear)],
  ["year: after a module unwired, input 2", after(clear, [unwire(49)]), year(clear)],
  ["year: after a module unwired, input 1", after(clear, [unwire(35)]), year(clear)],
  [
    "year: after the shed moved, input 1",
    after(clear, [move(shed, [1, 0])], sheltered),
    year(clear),
  ],
  ["year: after the pole moved, both", after(clear, [move(18, [0.4, 0])]), year(clear)],
  ["year: after nothing changed", after(clear), year(clear)],
  ["year: after a DC cable changed", after(cabled(30)), year(cabled(60))],
  ["year: after soiling changed", after(soiled(2)), year(soiled(3))],
  ["year: after the input limit changed", reloaded(clear, limited), year(clear)],
];

const rows = [
  ...(mapsOnly ? [] : years),
  ["maps: the roof faces", () => opened(false), maps] as const,
];

console.log(`\nThe year's run on the profile's plant, in WASM: ${SAMPLES} samples, in ms.`);

console.log(`${"".padEnd(36)}${"median".padStart(12)}${"worst".padStart(12)}`);

for (const [name, before, run] of rows) row(name, timed(before, run));
