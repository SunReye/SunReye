/// <reference types="bun" />
// Where the page keeps its engines' layers (ADR 37, #999): a browser without IndexedDB keeps
// nothing, and each build of the engine's WASM keys its own.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- states hold the maps' typed arrays. */
import { expect, test } from "bun:test";
import {
  Layers,
  buildOf,
  indexedStore,
} from "../../../../../../packages/builder/src/entries/results.ts";
import { Gate } from "./local.harness.ts";
import { PAUSE, RUN, house, memoryStore, results, scene, until } from "./results.harness.ts";

test("a browser without IndexedDB has no store, so the page runs as with nothing kept", async () => {
  expect(globalThis).not.toHaveProperty("indexedDB");
  expect(await indexedStore()).toBeUndefined();
});

test("a build is named by its WASM's bytes alone", () => {
  const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);

  expect(buildOf(wasm)).toBe(buildOf(wasm.slice()));
  expect(buildOf(wasm)).not.toBe(buildOf(new Uint8Array([0, 97, 115, 109, 2, 0, 0, 0])));
  expect(buildOf(wasm)).toMatch(/^[\da-f]{16}$/u);
});

test("a page on a plain-http address, where the browser gives no crypto.subtle, still names its build", () => {
  const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
  const named = buildOf(wasm);
  const real = globalThis.crypto;

  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: real.getRandomValues.bind(real) },
  });

  try {
    expect(buildOf(wasm)).toBe(named);
  } finally {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: real });
  }
});

test("an unchanged plant opens on what the session before kept, computing nothing afresh", async () => {
  const engine = house();
  const store = memoryStore();

  const session = async (build: string) => {
    const layers = new Layers(store, build);

    const { service, clock } = results(
      engine,
      2,
      new Gate(),
      undefined,
      undefined,
      undefined,
      layers,
    );

    service.run(RUN);
    service.scene(scene(engine), [], {});
    clock.pass(PAUSE);

    const { year } = await until(service, (state) => state.year !== undefined);

    await service.kept;
    service.end();

    return year?.answer;
  };

  const first = await session("one");
  const [table, ...years] = [...store.map.keys()].toSorted();

  expect([table, years]).toEqual(["one/table", ["one/years/2/0", "one/years/2/1"]]);

  if (first === undefined || "refused" in first) throw new Error("the first session ran no year");

  expect(first.traced).toBe(true);

  // The shading table and every unit's year come back: no Worker traces or runs a unit again.
  expect(await session("one")).toEqual({ ...first, traced: false });

  // A new build reads nothing an older one kept, and drops it.
  expect(await session("two")).toEqual(first);
  expect([...store.map.keys()].every((key) => key.startsWith("two/"))).toBe(true);
});
