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

/** `run` with string 67's DC cable `length` metres of 4 mm² copper. */
function cabled(run: string, length: number): string {
  const cables = JSON.stringify({ dc: { "67": { length, crossSection: 4 } } });

  // The run is one JSON object: its last brace closes it.
  return `${run.trimEnd().slice(0, -1)},"cables":${cables}}`;
}

const [short, long] = [cabled(clear, 30), cabled(clear, 60)];

/** An engine after it answered `run`, then took `steps` (#998): what it keeps of the run. */
const after =
  (run: string, steps: readonly object[] = [], unlimited = false) =>
  (): number => {
    const engine = opened(unlimited);

    year(run)(engine);

    for (const step of steps) send(wasm.engine_apply, engine, JSON.stringify(step));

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

// Each "after" row follows an answer to the clear year and one edit; the table kept rows follow
// an answer to another weather, which keeps the table and no unit's year.
const years: readonly (readonly [string, () => number, (engine: number) => void])[] = [
  ["year: nothing kept", () => opened(false), year(clear)],
  ["year: table kept", after(dull), year(clear)],
  ["year: table kept, overcast", after(clear), year(dull)],
  ["year: table kept, no limits", after(dull, [], true), year(clear)],
  ["year: after nothing changed", after(clear), year(clear)],
  ["year: after a module moved", after(clear, [move(49, [1.5, 0])]), year(clear)],
  ["year: after the pole moved", after(clear, [move(18, [0.4, 0])]), year(clear)],
  ["year: after a module unwired", after(clear, [{ op: "unwire", ids: [49] }]), year(clear)],
  ["year: after a DC cable changed", after(short), year(long)],
];

const rows = [
  ...(mapsOnly ? [] : years),
  ["maps: the roof faces", () => opened(false), maps] as const,
];

console.log(`\nThe year's run on the profile's plant, in WASM: ${SAMPLES} samples, in ms.`);

console.log(`${"".padEnd(36)}${"median".padStart(12)}${"worst".padStart(12)}`);

for (const [name, before, run] of rows) row(name, timed(before, run));
