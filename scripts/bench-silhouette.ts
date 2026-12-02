/// <reference types="bun" />
// fallow-ignore-file coverage-gaps -- times the WASM build; run by hand with `bun run bench:silhouette`.
// The sun path's silhouette in WASM (ADR 37, #1002): the engine's silhouette of a module and of a
// roof face on the profile's plant and on the large house, with the maps' neighbours none. It
// reports the median and longest of five runs, and judges none: the inspector asks it as a module
// is picked, so it must not hold a frame for long. Build the WASM first:
// `bun run --cwd packages/pv-wasm wasm`.
import { openEngine } from "../packages/scene/index.js";

const RUNS = 5;

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../packages/pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

const documents = {
  "profile's plant": await Bun.file(
    new URL("../crates/scene/benches/year/plant.json", import.meta.url),
  ).text(),
  "large house": await Bun.file(
    new URL("../crates/scene/benches/operations/house.json", import.meta.url),
  ).text(),
};

for (const [name, document] of Object.entries(documents)) {
  const engine = openEngine(instance.exports);
  const loaded = engine.load(document);

  if ("refused" in loaded) throw new Error(`${name}: ${loaded.refused.code}`);

  const elements = engine.elements();

  for (const kind of ["module", "face"]) {
    const ids = elements.filter((element) => element.kind === kind).map(({ id }) => id);
    const [first] = ids;

    if (first === undefined) continue;

    const times = Array.from({ length: RUNS }, () => {
      const start = performance.now();

      engine.silhouette(first);

      return performance.now() - start;
    }).toSorted((a, b) => a - b);

    const median = times[Math.floor(times.length / 2)] ?? 0;

    console.log(
      `${name}, ${kind} (${String(ids.length)} in the scene)`.padEnd(48),
      `median ${median.toFixed(1)} ms, longest ${(times.at(-1) ?? 0).toFixed(1)} ms`,
    );
  }
}
