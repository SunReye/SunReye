// Where the time slider's production per string comes from (ADR 35 *Time slider*, #1003): what a
// string measured, or its estimate, on a past day; the solar forecast for today and two more
// days; a clear sky run in the browser for any other day and for a day nothing is stored for.
import type { Id, Powered } from "@sunreye/scene";
import { dayAfter } from "./zoned.ts";

/** Measured or estimated, the forecast, or the browser's clear sky. */
export type Source = "measured" | "forecast" | "clear";

/** A span of a string's day and its mean watts over it, ms since 1970. */
export interface Interval {
  readonly from: number;
  readonly to: number;
  readonly watts: number;
}

/** One string's day as the host stores it. */
export interface StringDay {
  /** The scene's id of the string. */
  readonly id: Id;
  /** Split from its MPPT input's by modelled current, not measured on its own. */
  readonly estimated: boolean;
  readonly points: readonly Interval[];
}

/** Each string's production on plant-local day `day` (`YYYY-MM-DD`): what was measured or
 * estimated, or the forecast; none where the host stores none, which runs the clear sky. */
export type Production = (
  day: string,
  kind: Exclude<Source, "clear">,
) => Promise<readonly StringDay[] | undefined>;

/** A string's watts at the slider's instant. */
export interface StringPower {
  readonly id: Id;
  readonly watts: number;
  readonly estimated: boolean;
}

/** The forecast covers today and two more days (ADR 17). */
const FORECAST_DAYS = 2;

/** Where `day`'s production comes from, seen from plant-local `today`, by the date alone. */
export function sourceOf(day: string, today: string): Source {
  if (day < today) return "measured";

  return day <= dayAfter(today, FORECAST_DAYS) ? "forecast" : "clear";
}

/** Each string's watts at `at`, ms since 1970: a string without a span there shows none. */
export const powerAt = (strings: readonly StringDay[], at: number): readonly StringPower[] =>
  strings.flatMap(({ id, estimated, points }) => {
    const point = points.find(({ from, to }) => from <= at && at < to);

    return point === undefined ? [] : [{ id, watts: point.watts, estimated }];
  });

/** Each string's watts in an instant's answer: the clear sky's are no estimate. */
export const clearPower = ({ strings }: Pick<Powered, "strings">): readonly StringPower[] =>
  strings.map(({ id, power }) => ({ id, watts: power, estimated: false }));

/** A day as read: under way, or what the host answered, none where it stores nothing. */
export type Read =
  | { readonly reading: true }
  | { readonly strings: readonly StringDay[] | undefined };

/** The days read so far, each once, by day and kind. */
export class Days {
  readonly #production: Production | undefined;
  readonly #changed: () => void;
  readonly #read = new Map<string, Read>();

  constructor(production: Production | undefined, changed: () => void) {
    this.#production = production;
    this.#changed = changed;
  }

  /** `day`'s strings of `kind`, asked once; under way until the host answers, none where it
   * stores nothing or there is no host to ask. */
  of(day: string, kind: Exclude<Source, "clear">): Read {
    const key = `${day} ${kind}`;
    const kept = this.#read.get(key);

    if (kept !== undefined) return kept;

    if (this.#production === undefined) return { strings: undefined };

    const reading = { reading: true } as const;

    this.#read.set(key, reading);
    void this.#answered(key, this.#production, day, kind);

    return reading;
  }

  /** What the host answered for `key`; a failed read stores nothing, as a day it never stored. */
  async #answered(
    key: string,
    production: Production,
    day: string,
    kind: Exclude<Source, "clear">,
  ): Promise<void> {
    const strings = await production(day, kind).catch(() => null);

    this.#read.set(
      key,
      strings === null || strings?.length === 0 ? { strings: undefined } : { strings },
    );
    this.#changed();
  }
}
