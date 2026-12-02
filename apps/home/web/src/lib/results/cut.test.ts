/// <reference types="bun" />
// A year's run cut by UTC month (ADR 37, #1010): each results Worker is handed, and its engine
// parses, the weather of its own months alone. The cut is exact: a month's text holds every
// sample of that month as the whole run stamps it, so each month's part is the whole run's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a Worker is sent the compiled WASM. */
import { expect, test } from "bun:test";
import type { Steps, YearRun } from "../../../../../../packages/scene/index.d.ts";
import { cut, shares } from "../../../../../../packages/builder/src/results/months.ts";
import { Pool, type Channel } from "../../../../../../packages/builder/src/results/pool.ts";
import type { ToWorker } from "../../../../../../packages/builder/src/results/protocol.ts";
import type { TypicalYear } from "../api/core.ts";
import { ertragOf } from "../editor/typical-year.ts";
import { COMPILED, house, opened, PAUSE, scene, until } from "./results.harness.ts";

const DAY = 86_400;

/** Weather every `step` seconds from `start` for `count` samples, each column in a range a
 * year's run takes and no two neighbours alike. */
function weather(start: number, step: number, count: number): Steps {
  const column = (from: number, over: number) =>
    Array.from({ length: count }, (_, k) => from + (k % over));

  return {
    start,
    step,
    ghi: column(100, 601),
    dni: column(200, 499),
    dhi: column(50, 89),
    temperature: column(-5, 31),
    wind: Array.from({ length: count }, (_, k) => (k % 3 === 0 ? null : k % 7)),
  };
}

/** 2026 every 7 hours, which no month is a whole number of, from midnight on 1 January: samples
 * fall on a month's first midnight too. */
const SEVEN_HOURS = weather(Date.UTC(2026, 0, 1) / 1000, 7 * 3600, 1252);

const RUN: YearRun = {
  latitude: 52.52,
  longitude: 13.38,
  weather: SEVEN_HOURS,
  soiling: 2,
  warranty: { firstYear: 98, yearly: 0.5, years: 2 },
};

/** A month's text read back; only this test's own cuts are read. */
function read(text: string): YearRun {
  // SAFETY: a text `cut` wrote from a `YearRun`.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return JSON.parse(text) as YearRun;
}

/** Each sample of `steps` as its stamp and its columns' values. */
const samples = ({ start, step, ghi, dni, dhi, temperature, wind }: Steps) =>
  ghi.map((global, k) => ({
    unix: start + k * step,
    values: [global, dni[k], dhi[k], temperature[k], wind?.[k]],
  }));

const monthOf = (unix: number) => new Date(unix * 1000).getUTCMonth();

test("each month's text holds that month's samples alone, as the whole run stamps them", () => {
  const texts = cut(RUN);
  const whole = samples(SEVEN_HOURS);

  expect(texts).toHaveLength(12);

  for (const [month, text] of texts.entries()) {
    const part = read(text);

    expect(samples(part.weather)).toEqual(whole.filter(({ unix }) => monthOf(unix) === month));
    expect({ ...part, weather: null }).toEqual({ ...RUN, weather: null });
    expect(part.weather.step).toBe(SEVEN_HOURS.step);
  }

  // The sample at 00:00 UTC on 1 October is October's first, not September's last.
  expect(read(texts[9] ?? "").weather.start).toBe(Date.UTC(2026, 9, 1) / 1000);
  expect(texts.flatMap((text) => samples(read(text).weather))).toEqual(whole);
});

test("the core's typical year, as Home hands it to a run, is cut", () => {
  const { start, step, ghi, dni, dhi, temperature } = SEVEN_HOURS;

  // The API's own shape: wind always there, null where unknown.
  const year: TypicalYear = {
    latitude: 52.52,
    longitude: 13.38,
    sources: [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021],
    weather: {
      start,
      step,
      ghi: [...ghi],
      dni: [...dni],
      dhi: [...dhi],
      temperature: [...temperature],
      wind: ghi.map(() => null),
    },
  };

  const ertrag = ertragOf(year);

  if (!("run" in ertrag)) throw new Error("a typical year gave no run");

  const months = cut(ertrag.run).map((text) => read(text).weather.ghi.length);

  expect(months.every((count) => count > 0 && count < ghi.length)).toBe(true);
  expect(months.reduce((sum, count) => sum + count, 0)).toBe(ghi.length);
});

test("a month without a sample is a run of no weather", () => {
  const three = cut({ ...RUN, weather: weather(Date.UTC(2026, 5, 20) / 1000, 3600, 72) });

  expect(samples(read(three[5] ?? "").weather)).toHaveLength(72);
  expect(read(three[0] ?? "").weather).toMatchObject({ step: 3600, ghi: [], wind: [] });
});

test("a month whose samples other months part is handed all between its first and its last", () => {
  // Thirteen months at the day: January 2026 and January 2027.
  const long = weather(Date.UTC(2026, 0, 1) / 1000, DAY, 396);
  const january = read(cut({ ...RUN, weather: long })[0] ?? "").weather;

  expect(samples(january)).toEqual(samples(long));
  expect(samples(read(cut({ ...RUN, weather: long })[1] ?? "").weather)).toHaveLength(28);
});

test("weather the engine would refuse, or with a field the cut does not know, is handed whole", () => {
  const uneven = { ...RUN, weather: { ...SEVEN_HOURS, dni: [1, 2, 3] } };
  const halves = { ...RUN, weather: { ...SEVEN_HOURS, step: 0.5 } };
  // A column this cut does not know would be left out of every month.
  const more = { ...RUN, weather: { ...SEVEN_HOURS, pressure: SEVEN_HOURS.ghi } };

  for (const run of [uneven, halves, more])
    expect(cut(run)).toEqual(Array.from({ length: 12 }, () => JSON.stringify(run)));
});

/** A pool of `workers` Workers that only record what they are sent. */
function recording(workers: number) {
  const sent: ToWorker[][] = [];

  const spawn = (): Channel => {
    const heard: ToWorker[] = [];

    sent.push(heard);

    return {
      send: (message) => {
        heard.push(message);
      },
      heard: () => {
        // A recording Worker answers nothing.
      },
      end: () => {
        // Nothing to end.
      },
    };
  };

  return { pool: new Pool(COMPILED, workers, spawn), sent };
}

/** The months' texts each Worker was sent with its runs, by month. */
const texts = (sent: readonly ToWorker[]) =>
  sent.flatMap((message) => (message.kind === "run" ? [message.runs ?? {}] : []));

test("each Worker is sent the texts of its own months alone, and again only where one changed", () => {
  const { pool, sent } = recording(4);
  const first = cut(RUN);
  const shared = shares(SEVEN_HOURS, 4);

  void pool.year(first, SEVEN_HOURS);

  for (const [k, heard] of sent.entries()) {
    const months = shared[k] ?? [];

    expect(texts(heard)).toEqual([Object.fromEntries(months.map((m) => [m, first[m] ?? ""]))]);
  }

  // The same run again sends no text; a run whose June alone differs sends June's.
  const june = first.map((text, month) => (month === 5 ? `${text} ` : text));

  void pool.year(cut(RUN), SEVEN_HOURS);
  void pool.year(june, SEVEN_HOURS);

  const again = sent.map((heard) => texts(heard).slice(1));
  const holder = shared.findIndex((months) => months.includes(5));

  expect(again.map(([same]) => same)).toEqual([{}, {}, {}, {}]);
  expect(again.map(([, changed]) => changed)).toEqual(
    shared.map((_, k) => (k === holder ? { 5: june[5] ?? "" } : {})),
  );
  pool.end();
});

for (const workers of [1, 2, 4, 12]) {
  test(`over ${String(workers)} Workers a year of many samples a month is the page's own`, async () => {
    const engine = house();
    const { service, clock } = opened(engine, { workers });

    service.run(RUN);
    service.scene(scene(engine), [], {});
    clock.pass(PAUSE);

    const { year } = await until(service, (state) => state.year !== undefined);

    expect(year?.answer).toEqual(engine.year(RUN));
    service.end();
  });
}

test("three days over four Workers, most with months of no weather, are the page's own", async () => {
  const engine = house();
  const days: YearRun = { ...RUN, weather: weather(Date.UTC(2026, 5, 20) / 1000, 3600, 72) };
  const { service, clock } = opened(engine, { workers: 4 });

  service.run(days);
  service.scene(scene(engine), [], {});
  clock.pass(PAUSE);

  const { year } = await until(service, (state) => state.year !== undefined);

  expect(year?.answer).toEqual(engine.year(days));
  service.end();
});
