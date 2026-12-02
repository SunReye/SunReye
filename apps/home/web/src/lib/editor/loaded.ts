// What Home's editor opens on (#908, #931, #1000, #1003): the engine's artifact, compiled once for
// the page's engines and its results' Workers, the stored document of the layout in force, the
// core's module types and the catalogue's, the plant's devices, how the page runs its results, and
// the time slider's place, zone, production per string and each MPPT input's correction.
import { fetchModule, keyed } from "@sunreye/builder/editor";
import { buildOf, indexedStore, Layers, spawn, workersFor } from "@sunreye/builder/results";
import type { Core } from "../api/core.ts";
import { homeGarage } from "./garage.ts";
import { invertersOf, plantOf } from "./inverters.ts";
import { libraryOf, microInvertersOf, optimizersOf } from "./library.ts";
import { homeStore } from "./store.ts";
import { lentOf, timeOf } from "./timed.ts";
import { ertragOf } from "./typical-year.ts";

/** How long edits pause before a year's run and the maps (ADR 37). */
const PAUSE = 800;

/** The page's time, as the results and the typical year's asking read it. */
export const CLOCK = {
  after: (ms: number, then: () => void): (() => void) => {
    const timer = setTimeout(then, ms);

    return () => {
      clearTimeout(timer);
    };
  },
};

/** How the page runs its results: the artifact compiled once, the browser's cores, and the
 * layers IndexedDB keeps under the artifact's bytes, where it has IndexedDB. */
async function resultsOf(module: WebAssembly.Module, bytes: Uint8Array<ArrayBuffer>) {
  const kept = await indexedStore();
  const layers = kept && new Layers(kept, await buildOf(bytes));

  return {
    module,
    workers: workersFor(navigator.hardwareConcurrency),
    spawn,
    clock: CLOCK,
    pause: PAUSE,
    ...(layers && { layers }),
  };
}

/** The engine's artifact and the stored document of the layout in force; none without one. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the core's client, asked.
export async function loaded(from: Core) {
  const [artifact, layout, garage, types, catalogue, devices, capabilities, year, time] =
    await Promise.all([
      fetchModule(),
      from.layout(),
      homeGarage(from),
      from.moduleTypes(),
      from.moduleCatalogue(),
      from.devices(),
      from.capabilities(),
      from.typicalYear(),
      timeOf(from),
    ]);

  const sheets = "problem" in catalogue ? { sheets: [] } : catalogue;
  const listed = "problem" in devices ? [] : devices;
  const supports = "problem" in capabilities ? {} : capabilities.devices;
  const ertrag = ertragOf(year);

  return {
    wasm: artifact.exports,
    // A viewer, refused the typical year, runs no results and asks for no map.
    results: "viewer" in ertrag ? undefined : await resultsOf(artifact.module, artifact.bytes),
    ertrag,
    garage,
    library: libraryOf("problem" in types ? [] : types, sheets),
    optimizers: optimizersOf(sheets),
    microInverters: microInvertersOf(sheets),
    store: homeStore(from),
    stored: keyed("problem" in layout ? undefined : (layout.document ?? undefined)),
    inverters: invertersOf(listed, supports),
    plant: plantOf(listed, supports),
    ...lentOf(from, time, layout, supports),
  };
}
