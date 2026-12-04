// The dashboard scene's current sun and weather (ADR 23, ADR 35 *Live dashboard*): reads the
// plant's location once (admin only; viewers keep the fixed sun) and refreshes current time and
// stored weather every quarter hour, sharing the quarter's cache with `day.ts`.
import type { Place, Weather } from "@sunreye/builder";
import type { Core } from "../api/core.ts";
import { weatherNow } from "../weather/now.ts";
import { weatherAt, type WeatherRead } from "../weather/weather.ts";

/** Refresh cadence matching the forecast and spotlight step: 15 minutes. */
const STEP_MS = 15 * 60_000;

export type SkyCore = Pick<Core, "location" | "history" | "forecasts">;

async function readPlace(reader: Readonly<Pick<Core, "location">>): Promise<Place | undefined> {
  try {
    const loc = await reader.location();

    return "problem" in loc ? undefined : { latitude: loc.latitude, longitude: loc.longitude };
  } catch {
    return undefined;
  }
}

export class LiveSky {
  now = $state(Date.now());
  place = $state.raw<Place>();
  #read = $state.raw<readonly [WeatherRead, number]>();

  /** Current weather once read; undefined until the core answers. */
  readonly weather: Weather | undefined = $derived(
    this.#read === undefined ? undefined : weatherAt(...this.#read),
  );

  /** Follows `core` inside a component's set-up. */
  constructor(core: () => SkyCore) {
    this.#watchClock();
    this.#watchPlace(core);
    this.#watchWeather(core);
  }

  #watchClock(): void {
    $effect(() => {
      const timer = setInterval(() => {
        this.now = Date.now();
      }, STEP_MS);

      return () => {
        clearInterval(timer);
      };
    });
  }

  #watchPlace(core: () => SkyCore): void {
    $effect(() => {
      const reader = core();
      let current = true;

      void readPlace(reader).then((next) => {
        if (current) this.place = next;

        return null;
      });

      return () => {
        current = false;
      };
    });
  }

  #watchWeather(core: () => SkyCore): void {
    $effect(() => {
      const at = this.now;
      const reader = core();
      let current = true;

      void weatherNow(reader, at)
        .then((read) => {
          if (current) this.#read = read;

          return null;
        })
        .catch(() => null);

      return () => {
        current = false;
      };
    });
  }
}
