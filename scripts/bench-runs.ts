// fallow-ignore-file coverage-gaps -- shared by the profiles a person runs by hand.
// What the year's profiles share (`bun run bench:year`, `bun run bench:workers`): building the
// native half's runs and the release WASM, and a row's median and longest sample.

const root = new URL("../", import.meta.url).pathname;

function sh(command: readonly string[]): void {
  const { exitCode } = Bun.spawnSync([...command], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });

  if (exitCode !== 0) throw new Error(`${command.join(" ")} failed`);
}

/** The native half's rows named by `words`, which write the runs to `target/bench`, then the
 * release WASM. */
export function prepared(words: readonly string[]): void {
  sh(["cargo", "bench", "--locked", "-p", "sunreye-scene", "--bench", "year", "--", ...words]);
  sh(["bun", "run", "--cwd", "packages/pv-wasm", "wasm"]);
}

/** A row's median and longest sample. */
export function spread(times: readonly number[]): readonly [number, number] {
  const sorted = times.toSorted((a, b) => a - b);

  return [sorted[Math.floor(sorted.length / 2)] ?? 0, sorted.at(-1) ?? 0];
}
