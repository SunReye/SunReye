// The irradiance map's component tests' setup (#1001): a stored Satteldach and the engine's maps of
// it, the results service's side of the seam, and the editor opened on the roof.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the maps' typed arrays. */
import type { ComponentProps } from "svelte";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Filter, type Store } from "@sunreye/builder/editor";
import { openEngine, type Maps } from "@sunreye/scene";
import type { MapFeed } from "../../../../../../packages/builder/src/maps/sight.ts";
import { ROOF } from "./modules.harness.ts";
import { keepOpening, played, watched } from "./canvas.harness.ts";
import { settle } from "../motion/clock.harness.ts";

export type { Filter, Maps };

const wasm = await fetchWasm();

const WEATHER = {
  start: Date.UTC(2026, 0, 15, 11) / 1000,
  step: 30 * 86_400,
  ghi: [180, 300, 450, 600, 700, 750, 720, 640, 500, 350, 220, 160],
  dni: [500, 550, 600, 650, 700, 720, 700, 660, 600, 540, 480, 450],
  dhi: [50, 70, 90, 110, 120, 130, 125, 115, 100, 80, 60, 45],
  temperature: [2, 4, 8, 12, 17, 20, 22, 21, 16, 11, 6, 3],
} as const;

/** The stored Satteldach and the engine's maps of it. */
export function roof() {
  const engine = openEngine(wasm);
  const placed = engine.apply(ROOF);

  if ("refused" in placed) throw new TypeError(placed.refused.code);

  const document = engine.save();
  const maps = engine.maps({ latitude: 52.52, longitude: 13.38, weather: WEATHER });

  if (document instanceof Object || "refused" in maps) throw new TypeError("no roof");

  return { document, maps };
}

/** The results service's side of the seam: no answer until `give` gives one, as the service's
 * come after the scene has loaded. */
export function fed() {
  const listeners = new Set<(state: MapFeed["state"]) => void>();
  let state: MapFeed["state"] = {};

  const feed = {
    get state() {
      return state;
    },
    listen: (listener: (state: MapFeed["state"]) => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  } satisfies MapFeed;

  return {
    feed,
    /** An answer the feed holds from the start, as one kept from before the scene loaded. */
    hold: (maps: Maps) => {
      state = { maps: { answer: maps, stale: false } };
    },
    give: (maps: Maps, stale = false) => {
      state = { maps: { answer: maps, stale } };

      for (const listener of listeners) listener(state);
    },
  };
}

type EditorProps = ComponentProps<typeof Editor>;

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-02T00:00:00Z", warnings: [] }),
};

const refusal = (code: string): string => code;

export const SHOWS = { name: "module", pickable: ["face"], modes: ["select"], map: true } as const;
export const NOT = { name: "dach", pickable: ["face"], modes: ["select"] } as const;

/** The editor on the roof with `filters`, the first in force, its frames counted. */
export async function opened(
  filters: readonly [Filter, ...Filter[]],
  extra: Partial<EditorProps> = {},
) {
  keepOpening();

  const drawn = watched();
  const { document } = roof();
  const shown = await render(Editor, { wasm, store, filters, document, refusal, ...extra });

  await settle(() => page.getByRole("toolbar").query() !== null);
  played();
  drawn();
  played();

  return { shown, draws: () => drawn() };
}
