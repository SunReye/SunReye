// The sun path of a picked module or roof face (ADR 37 *Sun path*, #1002): the sun's paths on the
// 21st of each month, in the plant's local time, with an hour line across the months for each
// whole hour; and what the sun at a sample of them meets: the far horizon, the scene's silhouette
// from the picked place, or the place's own plane. The sun and the silhouette are the engine's;
// the horizon is the run's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a silhouette's shade is a typed array. */
import type { Engine, HorizonProfile, Id, Silhouette } from "@sunreye/scene";
import type { Move } from "../chart-reading/reader.svelte.ts";
import type { Place } from "./time.ts";
import { instantOf, wallOf } from "./zoned.ts";

/** The sun at a local time of a month's 21st: azimuth from south, west positive, and elevation,
 * both in degrees. */
export interface Sample {
  /** From 0 for January. */
  readonly month: number;
  /** Plant-local, since midnight. */
  readonly minutes: number;
  readonly azimuth: number;
  readonly elevation: number;
}

/** A month's path: the sun above the horizon at every quarter hour of the 21st. */
export interface MonthPath {
  readonly month: number;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  readonly points: readonly Sample[];
}

/** The same local hour on every 21st the sun is up at it, month by month. */
export interface HourLine {
  readonly hour: number;
  readonly points: readonly Sample[];
}

export interface Paths {
  readonly months: readonly MonthPath[];
  readonly hours: readonly HourLine[];
}

/** What the sun at a sample meets, first the horizon, then the scene. */
export interface SunReading extends Sample {
  readonly state: "free" | "scene" | "horizon" | "behind";
  /** In per cent: of a module, the share the scene shades. */
  readonly share?: number;
}

/** Where the sun path is drawn from. */
export interface SunReach {
  /** None for a viewer: no paths. */
  readonly place?: Place | undefined;
  /** The plant's IANA zone; UTC where none is given. */
  readonly zone?: string | undefined;
  /** Milliseconds since 1970: the year the paths are of. */
  readonly now: () => number;
}

const QUARTER = 15;
const HOUR = 60;
const DAY = 1440;

/** The silhouette's code for a sun behind the place's plane. */
const BEHIND = 255;

export class SunPaths {
  readonly #engine: Pick<Engine, "sun" | "silhouette">;
  readonly #reach: SunReach;
  #paths: Paths | undefined;

  constructor(engine: Pick<Engine, "sun" | "silhouette">, reach: SunReach) {
    this.#engine = engine;
    this.#reach = reach;
  }

  /** The paths over the plant's place, made once; none for a viewer. */
  get paths(): Paths | undefined {
    const { place } = this.#reach;

    if (place === undefined) return undefined;

    this.#paths ??= this.#made(place);

    return this.#paths;
  }

  /** What the scene closes of the sky seen from module or face `id`; none where the engine
   * refuses it. */
  silhouette(id: Id): Silhouette | undefined {
    const found = this.#engine.silhouette(id);

    return "refused" in found ? undefined : found;
  }

  /** The sample of any path nearest `azimuth` and `elevation`, within `within`, where one degree
   * of each axis is `per` long. */
  nearest(
    azimuth: number,
    elevation: number,
    per: { readonly azimuth: number; readonly elevation: number },
    within: number,
  ): Sample | undefined {
    let best: Sample | undefined;
    let least = within * within;

    for (const { points } of this.paths?.months ?? []) {
      for (const point of points) {
        const away =
          ((point.azimuth - azimuth) / per.azimuth) ** 2 +
          ((point.elevation - elevation) / per.elevation) ** 2;

        if (away <= least) {
          best = point;
          least = away;
        }
      }
    }

    return best;
  }

  /** The sample a key moves to from `from`, or from the highest sun where none is read: along
   * its path with Left and Right and to its ends with Home and End, to the next higher or lower
   * path at the same time of day with Up and Down. */
  along(from: Sample | null, key: Move): Sample | undefined {
    const { months } = this.paths ?? { months: [] };
    const ranked = months.toSorted((a, b) => peak(a) - peak(b));
    const here = from === null ? undefined : months.find(({ month }) => month === from.month);

    if (from === null || here === undefined)
      return ranked.at(-1)?.points.toSorted((a, b) => b.elevation - a.elevation)[0];

    if (key === "ArrowUp" || key === "ArrowDown")
      return nearInTime(ranked[ranked.indexOf(here) + (key === "ArrowUp" ? 1 : -1)], from);

    return alongPath(here.points, from, key);
  }

  #made(place: Place): Paths {
    const zone = this.#reach.zone ?? "UTC";
    const year = wallOf(zone, this.#reach.now()).day.slice(0, 4);

    const months = Array.from({ length: 12 }, (_, month): MonthPath => {
      const day = `${year}-${String(month + 1).padStart(2, "0")}-21`;
      const points: Sample[] = [];

      for (let minutes = 0; minutes < DAY; minutes += QUARTER) {
        const unix = instantOf(zone, { day, minutes }) / 1000;
        const { zenith, azimuth } = this.#engine.sun({ ...place, unix });

        if (zenith <= 90) points.push({ month, minutes, azimuth, elevation: 90 - zenith });
      }

      return { month, day, points };
    });

    return { months, hours: hoursOf(months) };
  }
}

/** Where a sideways key or Home and End move on a path's points, from `from`. */
function alongPath(
  points: readonly Sample[],
  from: Sample,
  key: Exclude<Move, "ArrowUp" | "ArrowDown">,
): Sample | undefined {
  const at = points.findIndex(({ minutes }) => minutes === from.minutes);
  const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: points.length - 1 }[key];

  return points[Math.min(points.length - 1, Math.max(0, to))];
}

/** The sample of `path` nearest `from`'s time of day; none without a path. */
const nearInTime = (path: MonthPath | undefined, from: Sample): Sample | undefined =>
  path?.points.toSorted(
    (a, b) => Math.abs(a.minutes - from.minutes) - Math.abs(b.minutes - from.minutes),
  )[0];

/** How high a path's sun stands at its peak. */
const peak = (path: MonthPath): number =>
  Math.max(...path.points.map(({ elevation }) => elevation));

/** The hour lines of `months`: each whole local hour's samples, month by month. */
function hoursOf(months: readonly MonthPath[]): readonly HourLine[] {
  const lines = Array.from({ length: DAY / HOUR }, (_, hour) => ({
    hour,
    points: months.flatMap(({ points }) => points.filter(({ minutes }) => minutes === hour * HOUR)),
  }));

  return lines.filter(({ points }) => points.length > 0);
}

/** What the sun at `sample` meets: the horizon first, which hides it before the scene could,
 * then the silhouette's node nearest it. */
export function readingAt(
  seen: {
    readonly silhouette: Silhouette | undefined;
    readonly horizon: HorizonProfile | undefined;
  },
  sample: Sample,
): SunReading {
  const { silhouette, horizon } = seen;
  const { azimuth, elevation } = sample;

  const hill =
    horizon?.[Math.round(azimuth + 180) % horizon.length]?.[1] ?? Number.NEGATIVE_INFINITY;

  if (elevation < hill) return { ...sample, state: "horizon" };

  if (silhouette === undefined) return { ...sample, state: "free" };

  const column = Math.round((azimuth + 180) / 2) % silhouette.columns;
  const row = Math.min(silhouette.rows - 1, Math.max(0, Math.round(elevation / 2)));
  const shade = silhouette.shade[row * silhouette.columns + column] ?? 0;

  if (shade === BEHIND) return { ...sample, state: "behind" };

  return shade > 0 ? { ...sample, state: "scene", share: shade } : { ...sample, state: "free" };
}
