// The page's results on the test's thread (#999): a small plant on the page's engine, a year of
// one noon a month, fake time, and the service on Workers that run where the test does.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- engines and answers' typed arrays. */
import type { Engine, Maps, Refused } from "../../../../../../packages/scene/index.d.ts";
import {
  Results,
  type Timers,
  type State,
} from "../../../../../../packages/builder/src/entries/results.ts";
import type { Channel } from "../../../../../../packages/builder/src/results/pool.ts";
import type { Layers, Store } from "../../../../../../packages/builder/src/results/store.ts";
import type { FromWorker } from "../../../../../../packages/builder/src/results/protocol.ts";
import { Gate, local } from "./local.harness.ts";
import { applied, houseOn, NOON, RUN, strungOn } from "./house.harness.ts";

export { applied, NOON, RUN };

const bytes = await Bun.file(
  new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
).bytes();

const module = new WebAssembly.Module(bytes);

/** The engine's WASM, compiled once as the page compiles it. */
export const COMPILED = module;
const { exports } = await WebAssembly.instantiate(module);

/** A Satteldach with three modules, the first two on micro-inverters wired into one circuit: the page's engine. */
export const house = (): Engine => houseOn(exports);

/** The same house with its modules in one string, 18, on inverter 8: the page's engine. */
export const strung = (): Engine => strungOn(exports);

/** Time that passes only when the test says. */
export class FakeClock implements Timers {
  #now = 0;
  #timers: { at: number; run: () => void }[] = [];

  readonly after = (ms: number, then: () => void): (() => void) => {
    const timer = { at: this.#now + ms, run: then };

    this.#timers.push(timer);

    return () => {
      this.#timers = this.#timers.filter((kept) => kept !== timer);
    };
  };

  pass(ms: number): void {
    this.#now += ms;

    const due = this.#timers.filter(({ at }) => at <= this.#now);

    this.#timers = this.#timers.filter(({ at }) => at > this.#now);

    for (const { run } of due) run();
  }
}

export const PAUSE = 800;

/** How a test's service differs from the plain one. */
export interface Opened {
  readonly workers?: number;
  readonly gate?: Gate;
  readonly compiled?: WebAssembly.Module;
  /** Sees each message a Worker posts. */
  readonly tap?: (message: FromWorker) => void;
  readonly spawn?: () => Channel;
  readonly layers?: Layers;
  /** The most cells the instant's Worker traces alone. */
  readonly alone?: number;
}

/** The service on `engine`'s scene, its Workers on the test's thread unless `spawn` is given. */
export function opened(engine: Engine, given: Opened = {}) {
  const clock = new FakeClock();
  const { layers, alone } = given;

  const service = new Results({
    module: given.compiled ?? module,
    workers: given.workers ?? 2,
    spawn: given.spawn ?? local(given.gate, given.tap),
    ...(layers && { layers }),
    ...(alone !== undefined && { alone }),
    merge: (parts, warranty) => engine.mergeYears(parts, warranty),
    clock,
    pause: PAUSE,
  });

  return { service, clock };
}

/** The service on `engine`'s scene, its Workers on the test's thread. */
export function results(
  engine: Engine,
  workers = 2,
  gate = new Gate(),
  compiled = module,
  tap?: (message: FromWorker) => void,
  spawn: () => Channel = local(gate, tap),
  layers?: Layers,
) {
  return opened(engine, { workers, gate, compiled, spawn, ...(layers && { layers }) });
}

/** The state `service` next tells that `holds`. */
export function until(
  service: Readonly<Results>,
  holds: (state: State) => boolean,
): Promise<State> {
  if (holds(service.state)) return Promise.resolve(service.state);

  const { promise, resolve } = Promise.withResolvers<State>();

  const stop = service.listen((state) => {
    if (!holds(state)) return;

    stop();
    resolve(state);
  });

  return promise;
}

/** `maps` with each face's values as an array, whose NaNs compare equal. */
export const plain = (maps: Maps | Refused | undefined) =>
  maps === undefined || "refused" in maps
    ? maps
    : maps.faces.map((face) => ({ ...face, values: [...face.values] }));

/** `engine`'s scene as the host sends it after a step. */
export const scene = (engine: Engine): string => {
  const saved = engine.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  return saved;
};

/** A store over a map, as IndexedDB keeps bytes under keys. */
export function memoryStore(): Store & { readonly map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>();

  return {
    map,
    read: (key: string) => Promise.resolve(map.get(key)),
    write: (key: string, written: Uint8Array) => {
      map.set(key, written);

      return Promise.resolve();
    },
    keys: () => Promise.resolve([...map.keys()]),
    remove: (key: string) => {
      map.delete(key);

      return Promise.resolve();
    },
  };
}

/** The instant's, the year's and the maps' `field`, in that order. */
export const shown = (state: State, field: "answer" | "stale") =>
  [state.instant, state.year, state.maps].map((answer) => answer?.[field]);
