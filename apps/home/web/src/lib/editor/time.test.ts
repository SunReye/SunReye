/// <reference types="bun" />
// The time slider in Ertrag (ADR 35 *Time slider*, ADR 37, #1003): a plant-local day and time
// that move the sun as pv reckons it, with each string's production for that instant; for a viewer,
// who has no location, there is none. Every test names its mode (ADR 31); time is the bench's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import { expect, test } from "bun:test";
import type { Production } from "../../../../../../packages/builder/src/editor/time.ts";
import type { View } from "../../../../../../packages/builder/src/editor/view.ts";
import { Gate, local } from "../results/local.harness.ts";
import { COMPILED, FakeClock, PAUSE, house, scene, strung } from "../results/results.harness.ts";
import { bench, type Bench } from "./editor.harness.ts";

const BERLIN = { latitude: 52.52, longitude: 13.38 };
const ZONE = "Europe/Berlin";

/** 12:00 in Berlin on 2026-06-21, summer time. */
const MIDSUMMER = Date.UTC(2026, 5, 21, 10);

/** The editor on the results harness's house over Berlin, its clock at `at`. */
const located = (at = MIDSUMMER) => bench(scene(house()), { place: BERLIN, zone: ZONE, at });

test("in Select the Ertrag level's slider stands at the plant's now, the sun where pv reckons it", () => {
  const { editor } = located();

  editor.act("level.ertrag");

  expect(editor.view.time).toMatchObject({
    day: "2026-06-21",
    minutes: 720,
    unix: MIDSUMMER / 1000,
  });
  expect(editor.view.time?.sun).toEqual(house().sun({ ...BERLIN, unix: MIDSUMMER / 1000 }));
});

test("in Select the slider shows only where the filter keeps time, and not for a viewer", () => {
  const { editor } = located();

  expect(editor.view.time).toBeUndefined();

  editor.act("level.modules");

  expect(editor.view.time).toBeUndefined();

  const viewer = bench(scene(house()), { zone: ZONE, at: MIDSUMMER }).editor;

  viewer.act("level.ertrag");

  expect(viewer.view.time).toBeUndefined();
});

test("in Select a day and a time picked move the sun to that plant-local instant", () => {
  const { editor } = located();

  editor.act("level.ertrag");
  editor.time({ day: "2026-12-21", minutes: 9 * 60 });

  // 09:00 in Berlin in winter is 08:00 UTC.
  const unix = Date.UTC(2026, 11, 21, 8) / 1000;

  expect(editor.view.time).toMatchObject({ day: "2026-12-21", minutes: 540, unix });
  expect(editor.view.time?.sun).toEqual(house().sun({ ...BERLIN, unix }));
});

/** 10:00 in Berlin on `day`, summer time, in ms. */
const ten = (day: number) => Date.UTC(2026, 5, day, 8);

/** What the host stores of string 18: measured on 20 June, forecast on 22 June, at 10:00. */
const STORED = new Map([
  ["2026-06-20 measured", { at: ten(20), watts: 900 }],
  ["2026-06-22 forecast", { at: ten(22), watts: 700 }],
]);

/** A host that stores `STORED`, noting each read. */
function stored() {
  const read: string[] = [];

  const production: Production = (day, kind) => {
    read.push(`${day} ${kind}`);

    const kept = STORED.get(`${day} ${kind}`);

    return Promise.resolve(
      kept && [
        {
          id: 18,
          estimated: kind === "measured",
          points: [{ from: kept.at, to: kept.at + 900_000, watts: kept.watts }],
        },
      ],
    );
  };

  return { production, read };
}

/** The editor on the strung house over Berlin at midsummer noon, its results on Workers on the
 * test's thread, and the host's stored production. */
function strungBench(production?: Production): Bench & { readonly clock: FakeClock } {
  const clock = new FakeClock();

  const benched = bench(scene(strung()), {
    place: BERLIN,
    zone: ZONE,
    at: MIDSUMMER,
    ...(production !== undefined && { production }),
    results: { module: COMPILED, workers: 1, spawn: local(new Gate()), clock, pause: PAUSE },
  });

  benched.idle();

  return { ...benched, clock };
}

/** The view the editor next publishes that `holds`. */
function until(editor: Bench["editor"], holds: (view: View) => boolean): Promise<View> {
  if (holds(editor.view)) return Promise.resolve(editor.view);

  const { promise, resolve } = Promise.withResolvers<View>();

  const stop = editor.subscribe((view) => {
    if (!holds(view)) return;

    stop();
    resolve(view);
  });

  return promise;
}

test("in Select a past day shows what each string measured at the instant, an estimate marked", async () => {
  const { production, read } = stored();
  const { editor } = strungBench(production);

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-20", minutes: 600 });

  expect(editor.view.time).toMatchObject({ source: "measured", computing: true });

  const { time } = await until(editor, (view) => view.time?.computing === undefined);

  expect(time?.strings).toEqual([{ id: 18, watts: 900, estimated: true }]);
  expect(read).toEqual(["2026-06-21 forecast", "2026-06-20 measured"]);
});

test("in Select today and two more days show the forecast, a later day the clear sky", async () => {
  const { production, read } = stored();
  const { editor } = strungBench(production);

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-22", minutes: 600 });

  const { time } = await until(editor, (view) => view.time?.computing === undefined);

  expect(time).toMatchObject({
    source: "forecast",
    strings: [{ id: 18, watts: 700, estimated: false }],
  });

  editor.time({ day: "2026-06-24", minutes: 600 });

  expect(editor.view.time?.source).toBe("clear");
  expect(read).toEqual(["2026-06-21 forecast", "2026-06-22 forecast"]);
});

test("in Select another date, and a day with nothing stored, run the clear sky in the browser", async () => {
  const { production } = stored();
  const { editor } = strungBench(production);
  const unix = ten(19) / 1000;

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-19", minutes: 600 });

  const { time } = await until(editor, (view) => view.time?.computing === undefined);
  const clear = strung().results({ ...BERLIN, unix, clear: true });

  expect(time?.source).toBe("clear");
  expect(time?.strings).toEqual(
    clear.strings.map(({ id, power }) => ({ id, watts: power, estimated: false })),
  );
});

test("in Select a viewer runs no clear sky, and nothing on the slider changes the scene", async () => {
  const viewer = bench(scene(strung()), { zone: ZONE, at: MIDSUMMER });

  viewer.editor.act("level.ertrag");

  expect(viewer.editor.view.time).toBeUndefined();

  const { editor, calls, idle } = strungBench();

  editor.act("level.ertrag");
  calls.length = 0;
  editor.time({ day: "2026-03-21", minutes: 480 });
  await until(editor, (view) => view.time?.computing === undefined);
  idle();

  expect(
    calls.map(({ name }) => name).filter((name) => !["sun", "read", "elements"].includes(name)),
  ).toEqual([]);
  expect(editor.view.unsaved).toBe(false);
});
