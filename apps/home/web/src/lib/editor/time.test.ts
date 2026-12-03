/// <reference types="bun" />
// The time slider in Ertrag (ADR 35 *Time slider*, ADR 37, #1003): a plant-local day and time
// that move the sun as pv reckons it, with each string's production for that instant; for a viewer,
// who has no location, there is none. Every test names its mode (ADR 31); time is the bench's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import { expect, test } from "bun:test";
import { house, scene, strung } from "../results/results.harness.ts";
import { bench } from "./editor.harness.ts";
import {
  BERLIN,
  located,
  MIDSUMMER,
  stored,
  strungBench,
  ten,
  viewed,
  ZONE,
} from "./time.harness.ts";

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

test("in Select the slider's today is the plant's, which its Heute picks, past UTC's midnight", () => {
  // 00:30 in Berlin on 22 June, still 21 June in UTC.
  const { editor } = located(Date.UTC(2026, 5, 21, 22, 30));

  editor.act("level.ertrag");

  expect(editor.view.time).toMatchObject({ today: "2026-06-22", day: "2026-06-22", minutes: 30 });

  editor.time({ day: "2026-03-01", minutes: 600 });

  expect(editor.view.time?.today).toBe("2026-06-22");
});

test("in Select the sun stands at the plant's now on every level, docked only where the filter keeps time, and not for a viewer", () => {
  const { editor } = located();

  // The sun of every level (ADR 35 *The sun*), in the view bar's popover.
  expect(editor.view.time).toMatchObject({ day: "2026-06-21", minutes: 720, docked: false });
  expect(editor.view.time?.sun).toEqual(house().sun({ ...BERLIN, unix: MIDSUMMER / 1000 }));

  editor.act("level.modules");

  expect(editor.view.time?.docked).toBe(false);

  editor.act("level.ertrag");

  expect(editor.view.time?.docked).toBe(true);

  const viewer = bench(scene(house()), { zone: ZONE, at: MIDSUMMER }).editor;

  expect(viewer.view.time).toBeUndefined();

  viewer.act("level.ertrag");

  expect(viewer.view.time).toBeUndefined();
});

test("in Select the studio keeps its fixed afternoon until the sun is moved; Ertrag lights it from the plant's now", () => {
  // ADR 35 *Light*, the owner's ruling of 2026-12-03 (#1040).
  const { editor } = located();

  expect(editor.view.time?.lit).toBe(false);

  editor.act("level.ertrag");

  expect(editor.view.time?.lit).toBe(true);

  editor.act("level.buildings");

  expect(editor.view.time?.lit).toBe(false);

  editor.time({ day: "2026-06-21", minutes: 600 });

  expect(editor.view.time?.lit).toBe(true);

  editor.act("level.ertrag");
  editor.act("level.modules");

  // Moved once, the instant lights every level.
  expect(editor.view.time).toMatchObject({ lit: true, minutes: 600 });
});

test("in Select a play moves the sun: the studio is lit by it", () => {
  const { editor } = located();

  editor.time({ play: "day" });

  expect(editor.view.time?.lit).toBe(true);
});

test("in Select outside Ertrag a day picked moves the sun but tells no production and runs no clear sky", () => {
  const { production, read } = stored();
  const { editor, calls, idle } = strungBench(production);

  calls.length = 0;
  editor.time({ day: "2026-06-19", minutes: 600 });
  idle();

  const unix = ten(19) / 1000;

  expect(editor.view.time).toMatchObject({ day: "2026-06-19", minutes: 600, unix });
  expect(editor.view.time?.sun).toEqual(strung().sun({ ...BERLIN, unix }));
  expect(editor.view.time?.source).toBeUndefined();
  expect(editor.view.time?.strings).toBeUndefined();
  expect(read).toEqual([]);
  expect(calls.map(({ name }) => name).filter((name) => !["sun"].includes(name))).toEqual([]);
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

test("in Select a past day shows what each string measured at the instant, an estimate marked", async () => {
  const { production, read } = stored();
  const { editor } = strungBench(production);

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-20", minutes: 600 });

  expect(editor.view.time).toMatchObject({ source: "measured", computing: true });

  const { time } = await viewed(editor, (view) => view.time?.computing === undefined);

  expect(time?.strings).toEqual([{ id: 18, watts: 900, estimated: true }]);
  expect(read).toEqual(["2026-06-21 forecast", "2026-06-20 measured"]);
});

test("in Select today and two more days show the forecast, a later day the clear sky", async () => {
  const { production, read } = stored();
  const { editor } = strungBench(production);

  editor.act("level.ertrag");
  editor.time({ day: "2026-06-22", minutes: 600 });

  const { time } = await viewed(editor, (view) => view.time?.computing === undefined);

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

  const { time } = await viewed(editor, (view) => view.time?.computing === undefined);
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
  await viewed(editor, (view) => view.time?.computing === undefined);
  idle();

  expect(
    calls.map(({ name }) => name).filter((name) => !["sun", "read", "elements"].includes(name)),
  ).toEqual([]);
  expect(editor.view.unsaved).toBe(false);
});
