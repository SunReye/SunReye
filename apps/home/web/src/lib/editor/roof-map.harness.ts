// The irradiance map's component tests' setup (#1001): a stored Satteldach, the editor opened on it
// with the page's real results service on the app's own Workers, and a year's run to hand it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the maps' typed arrays. */
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import wasmUrl from "@sunreye/pv-wasm/pv.wasm?url";
import { spawn, type Options } from "@sunreye/builder/results";
import { Editor, fetchWasm, type Filter, type MapNote, type Store } from "@sunreye/builder/editor";
import { openEngine, type YearRun } from "@sunreye/scene";
import { MINIATURE_YEAR } from "../results/miniature-year.ts";
import { ROOF } from "./modules.harness.ts";
import { keepOpening, played, watched } from "./canvas.harness.ts";
import { settle } from "../motion/clock.harness.ts";

const wasm = await fetchWasm();
const compiled = await WebAssembly.compile(await (await fetch(wasmUrl)).arrayBuffer());

/** The year's run the results are handed. */
export const RUN = { latitude: 52.52, longitude: 13.38, weather: MINIATURE_YEAR } satisfies YearRun;

/** The stored Satteldach and the engine's maps of it, for what the test compares with. */
export function roof() {
  const engine = openEngine(wasm);
  const placed = engine.apply(ROOF);

  if ("refused" in placed) throw new TypeError(placed.refused.code);

  const document = engine.save();
  const maps = engine.maps(RUN);

  if (document instanceof Object || "refused" in maps) throw new TypeError("no roof");

  return { document, maps };
}

/** Time the results' pause waits on: it runs at once, until `hold` stops it. */
const pause = { held: false };

/** Holds every pause from now on, so that no new answer lands; `release` lets the next run. */
export const hold = (held: boolean): void => {
  pause.held = held;
};

/** The results as the page runs them: the app's Workers, one, and a pause that is none. */
const results: Omit<Options, "merge"> = {
  module: compiled,
  workers: 1,
  spawn,
  clock: {
    after: (ms, then) => {
      const timer = setTimeout(() => {
        if (!pause.held) then();
      }, ms);

      return () => {
        clearTimeout(timer);
      };
    },
  },
  pause: 0,
};

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-02T00:00:00Z", warnings: [] }),
};

const refusal = (code: string): string => code;

export const SHOWS = { name: "module", pickable: ["face"], modes: ["select"], map: true } as const;
export const NOT = { name: "dach", pickable: ["face"], modes: ["select"] } as const;

/** The editor on the roof with `filters`, the first in force, its frames counted; its results run
 * on `run` where one is given (and so make the maps), else make none. */
export async function opened(
  filters: readonly [Filter, ...Filter[]],
  extra: {
    readonly withResults?: boolean;
    readonly run?: YearRun;
    readonly mapNote?: MapNote;
  } = {},
) {
  const { withResults = true, ...props } = extra;

  hold(false);
  keepOpening();

  const drawn = watched();
  const { document } = roof();

  const shown = await render(Editor, {
    wasm,
    store,
    filters,
    document,
    refusal,
    ...(withResults && { results }),
    ...props,
  });

  await settle(() => page.getByRole("toolbar").query() !== null);
  played();
  drawn();
  played();

  return { shown, draws: () => drawn() };
}
