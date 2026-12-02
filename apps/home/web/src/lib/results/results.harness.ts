// The page's results on the test's thread (#999): a small plant on the page's engine, a year of
// one noon a month, fake time, and the service on Workers that run where the test does.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- engines and answers' typed arrays. */
import type {
  Answer,
  Engine,
  Instant,
  Maps,
  Operation,
  Refused,
  YearRun,
} from "../../../../../../packages/scene/index.d.ts";
import { openEngine } from "../../../../../../packages/scene/index.js";
import {
  Results,
  type Clock,
  type State,
} from "../../../../../../packages/builder/src/entries/results.ts";
import type { Channel } from "../../../../../../packages/builder/src/results/pool.ts";
import type { Layers, Store } from "../../../../../../packages/builder/src/results/store.ts";
import type { FromWorker } from "../../../../../../packages/builder/src/results/protocol.ts";
import { Gate, local } from "./local.harness.ts";

const bytes = await Bun.file(
  new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
).bytes();

const module = new WebAssembly.Module(bytes);

/** The engine's WASM, compiled once as the page compiles it. */
export const COMPILED = module;
const { exports } = await WebAssembly.instantiate(module);

const MODULE = {
  kind: "module",
  name: "AIKO-A440-MAH54Db",
  pmax: 440,
  vmp: 34.38,
  imp: 12.8,
  voc: 40.82,
  isc: 13.92,
  powerCoefficient: -0.26,
  voltageCoefficient: -0.22,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.757,
  bypassDiodes: 3,
} as const;

const INPUT = {
  mpptMinVoltage: 16,
  mpptMaxVoltage: 60,
  startVoltage: 22,
  maxVoltage: 65,
  maxCurrent: 13,
};

const MICRO = {
  kind: "microInverter",
  maker: "Maker",
  model: "M1",
  modulesServed: 1,
  inputs: [INPUT],
  tracking: "tracked",
  acRating: 800,
  efficiency: 96.5,
  maxOnCircuit: 5,
} as const;

export const applied = (engine: Readonly<Engine>, operation: Operation): Answer => {
  const answer: Answer | Refused = engine.apply(operation);

  if ("refused" in answer) throw new Error(answer.refused.code);

  return answer;
};

/** A Satteldach with three modules, the first two on micro-inverters wired into one circuit: the page's engine. */
export function house(): Engine {
  const engine = openEngine(exports);

  const steps: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
    { op: "addType", type: MODULE },
    { op: "layRow", face: 11, start: [2, 6.5], end: [4.4, 6.5] },
    { op: "addType", type: MICRO },
    { op: "attach", ids: [15, 16], type: 18 },
    { op: "wire", ids: [19, 20], into: "new" },
  ];

  for (const step of steps) applied(engine, step);

  return engine;
}

/** One noon a month through 2026, thirty days apart: every month has a sample. */
export const RUN: YearRun = {
  latitude: 52.52,
  longitude: 13.38,
  weather: {
    start: Date.UTC(2026, 0, 15, 11) / 1000,
    step: 30 * 86_400,
    ghi: [180, 300, 450, 600, 700, 750, 720, 640, 500, 350, 220, 160],
    dni: [500, 550, 600, 650, 700, 720, 700, 660, 600, 540, 480, 450],
    dhi: [50, 70, 90, 110, 120, 130, 125, 115, 100, 80, 60, 45],
    temperature: [2, 4, 8, 12, 17, 20, 22, 21, 16, 11, 6, 3],
  },
  warranty: { firstYear: 98, yearly: 0.5, years: 2 },
};

export const NOON: Instant = {
  latitude: 52.52,
  longitude: 13.38,
  unix: Date.UTC(2026, 5, 21, 11) / 1000,
  ghi: 800,
  dni: 700,
  dhi: 120,
  temperature: 25,
};

/** Time that passes only when the test says. */
export class FakeClock implements Clock {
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
  const clock = new FakeClock();

  const service = new Results({
    module: compiled,
    workers,
    spawn,
    ...(layers && { layers }),
    merge: (parts, warranty) => engine.mergeYears(parts, warranty),
    clock,
    pause: PAUSE,
  });

  return { service, clock };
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
