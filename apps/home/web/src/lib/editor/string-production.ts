// Home's production per string for the time slider (ADR 35 *Time slider*, #1003): over the
// plant-local day, a past day's stored history of each scene string's `pv.string.power`, its
// estimates marked (ADR 17), or the latest forecast, each target held to the next. A string the
// scene lacks or with no value shows none; a day with nothing runs the browser's clear sky.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's own answers, read in place. */
import type { Production, StringDay } from "@sunreye/builder/editor";
import type { Core, Forecasts, History, Problem, PvString } from "../api/core.ts";
import { held } from "../forecast/forecast.ts";
import { plantInstant } from "../plant-day.ts";

/** What of the layout in force the reader needs: its strings and their scene ids. */
export interface Stringed {
  readonly strings: readonly Pick<PvString, "id" | "device">[];
  /** Each scene string's id to the core's (ADR 34 *Two ids*). */
  readonly sceneStrings?: Readonly<Record<string, number>>;
}

/** A scene string, the device it is on, and the series its power is stored in. */
interface Wired {
  readonly id: number;
  readonly device: number;
  readonly series: string;
}

const DAY_MS = 86_400_000;

export type Read = Pick<Core, "history" | "forecasts">;

/** `wired`'s answers on `device` as intervals, by the series asked. */
async function pointsOf(
  core: Read,
  kind: Parameters<Production>[1],
  device: number,
  series: readonly string[],
  [from, to]: readonly [Date, Date],
) {
  if (kind === "measured") {
    const answers = await core.history(device, series, from, to);

    return answers.map((answer: Readonly<History | Problem>) =>
      "problem" in answer
        ? []
        : answer.points.map(({ start, end, mean }) => ({
            from: Date.parse(start),
            to: Date.parse(end),
            watts: mean,
          })),
    );
  }

  const answers = await core.forecasts(device, series, from, to);

  return answers.map((answer: Readonly<Forecasts | Problem>) =>
    "problem" in answer
      ? []
      : held(answer.points).map(({ start, end, power }) => ({
          from: start,
          to: end,
          watts: power,
        })),
  );
}

/** The reader of `layout`'s scene strings from `core`, `estimated` naming each device's split
 * series, over days in `zone`. */
export function productionOf(
  core: Read,
  layout: Stringed,
  estimated: Readonly<Record<string, readonly string[] | undefined>>,
  zone: string,
): Production {
  const scene = new Map(
    Object.entries(layout.sceneStrings ?? {}).map(([id, of]) => [of, Number(id)] as const),
  );

  const wired: readonly Wired[] = layout.strings.flatMap(({ id, device }) => {
    const on = scene.get(id);

    return on === undefined ? [] : [{ id: on, device, series: `pv.string.power[${id}]` }];
  });

  const devices = [...new Set(wired.map(({ device }) => device))];

  return async (day, kind) => {
    const days = Date.parse(`${day}T00:00Z`) / DAY_MS;
    const span = [plantInstant(zone, days, 0), plantInstant(zone, days, 24)] as const;

    const read = await Promise.all(
      devices.map(async (device): Promise<StringDay[]> => {
        const on = wired.filter((each) => each.device === device);
        const series = on.map((each) => each.series);
        const points = await pointsOf(core, kind, device, series, span);
        // A forecast is no estimate of a measured value: "≈" marks a past day's alone.
        const split = kind === "measured" ? (estimated[String(device)] ?? []) : [];

        return on.flatMap((each, at) => {
          const kept = points[at] ?? [];

          return kept.length === 0
            ? []
            : [{ id: each.id, estimated: split.includes(each.series), points: kept }];
        });
      }),
    );

    return read.flat();
  };
}
