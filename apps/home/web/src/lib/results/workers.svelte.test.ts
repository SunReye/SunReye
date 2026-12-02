// The page's results Workers as the app's Vite serves them (ADR 37, #1000): `browser.ts` spawns
// module Workers on `new URL("./worker.ts", import.meta.url)`, which bun's own Workers prove
// nothing about. A Worker that loads answers the instant; one Vite cannot resolve never does.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the state holds the maps' typed arrays. */
import { expect, test } from "vitest";
import wasmUrl from "@sunreye/pv-wasm/pv.wasm?url";
import { Results, spawn, type State } from "@sunreye/builder/results";
import { openEngine } from "@sunreye/scene";

const NOON = {
  latitude: 52.52,
  longitude: 13.38,
  unix: Date.UTC(2026, 5, 21, 11) / 1000,
  ghi: 800,
  dni: 700,
  dhi: 120,
  temperature: 25,
};

test("the app's Workers load the engine and answer an instant", async () => {
  const module = await WebAssembly.compile(await (await fetch(wasmUrl)).arrayBuffer());
  const engine = openEngine((await WebAssembly.instantiate(module)).exports);
  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  const results = new Results({
    module,
    workers: 1,
    spawn,
    merge: (parts, warranty) => engine.mergeYears(parts, warranty),
    // Nothing here waits for a pause: the instant is asked at once.
    clock: { after: () => () => {} },
    pause: 0,
  });

  let state: State = results.state;

  results.listen((next) => {
    state = next;
  });
  results.scene(document, [], {});
  results.at(NOON);

  await expect
    .poll(() => state.instant?.answer)
    .toEqual({
      strings: [],
      inputs: [],
      inverters: [],
      microInverters: [],
      acCircuits: [],
    });
  expect(state.failed).toBeUndefined();

  results.end();
});
