/// <reference types="bun" />
// The time slider played (ADR 35 *Time slider*, ADR 37 *Shadows*, #1003): Tag runs the picked day
// from sunrise to sunset, Jahr holds the time through the 21st of each month, the sun tweened;
// both stop on any input, and on the still tier step without a tween. Time is the bench's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import { expect, test } from "bun:test";
import {
  DAY_PLAY,
  STILL_STEP,
  YEAR_STEP,
  YEAR_TWEEN,
} from "../../../../../../packages/builder/src/editor/time.ts";
import { house, scene } from "../results/results.harness.ts";
import { bench, key, pointer, wheel, type Bench } from "./editor.harness.ts";
import { BERLIN, daylight, located, MIDSUMMER, sunOn, ZONE } from "./time.harness.ts";

test("in Select Tag plays the picked day from sunrise to sunset, then stops there", () => {
  const { editor, later } = located();
  const [rise, set] = daylight("2026-06-21");

  editor.act("level.ertrag");
  editor.time({ play: "day" });

  expect(editor.view.time).toMatchObject({ playing: "day", minutes: rise });

  later(DAY_PLAY / 2);

  const half = editor.view.time?.minutes ?? 0;

  expect(half).toBeGreaterThan(rise + 60);
  expect(half).toBeLessThan(set - 60);

  later(DAY_PLAY);

  expect(editor.view.time).toMatchObject({ minutes: set, day: "2026-06-21" });
  expect(editor.view.time?.playing).toBeUndefined();
});

test("in Select Jahr holds the time and steps through the 21st of each month, the sun tweened", () => {
  const { editor, later } = located();
  editor.act("level.ertrag");
  editor.time({ day: "2026-06-03", minutes: 720 });
  editor.time({ play: "year" });

  // The picked month's own 21st first.
  expect(editor.view.time).toMatchObject({ playing: "year", day: "2026-06-21", minutes: 720 });

  later(YEAR_TWEEN / 2);

  const midway = editor.view.time?.sun;

  expect(midway).not.toEqual(sunOn("2026-06-03", 10));
  expect(midway).not.toEqual(sunOn("2026-06-21", 10));

  later(YEAR_STEP - YEAR_TWEEN / 2);

  expect(editor.view.time).toMatchObject({ day: "2026-07-21", minutes: 720 });

  later(YEAR_TWEEN);

  expect(editor.view.time?.sun).toEqual(sunOn("2026-07-21", 10));

  later(YEAR_STEP * 12);

  // Through May: twelve 21sts, every month's once, and the play stops there.
  expect(editor.view.time).toMatchObject({ day: "2027-05-21", minutes: 720 });
  expect(editor.view.time?.playing).toBeUndefined();
});

test("in Select any input stops the play where it stands", () => {
  const inputs: readonly ((bench: Bench) => void)[] = [
    ({ editor }) => {
      key(editor, "Escape");
    },
    ({ editor }) => {
      editor.act("level.modules");
    },
    ({ editor }) => {
      editor.select(15);
    },
    ({ editor }) => {
      editor.enter({ day: "2026-07-01" });
    },
    ({ editor }) => {
      wheel(editor, [400, 300], 120);
    },
    ({ editor }) => {
      pointer(editor, "down", [400, 300]);
    },
    ({ editor }) => {
      editor.time({ day: "2026-06-21", minutes: editor.view.time?.minutes ?? 0 });
    },
  ];

  for (const input of inputs) {
    const benched = located();

    benched.editor.act("level.ertrag");
    benched.editor.time({ play: "day" });
    benched.later(DAY_PLAY / 4);
    input(benched);

    const minutes = benched.editor.view.time?.minutes;

    benched.later(DAY_PLAY / 4);

    expect(benched.editor.view.time?.playing).toBeUndefined();
    expect(benched.editor.view.time?.minutes).toBe(minutes);
  }
});

test("in Select on the still tier Tag steps by the hour and Jahr jumps without a tween", () => {
  const benched = bench(scene(house()), {
    place: BERLIN,
    zone: ZONE,
    at: MIDSUMMER,
    motion: () => "still",
  });

  const { editor, later } = benched;
  const [rise] = daylight("2026-06-21");

  editor.act("level.ertrag");
  editor.time({ play: "day" });

  const first = editor.view.time?.minutes ?? 0;

  expect(first % 60).toBe(0);
  expect(first).toBeGreaterThanOrEqual(rise);

  later(STILL_STEP);

  expect(editor.view.time?.minutes).toBe(first + 60);

  editor.time({ day: "2026-06-03", minutes: 720 });
  editor.time({ play: "year" });
  later(1);

  expect(editor.view.time?.sun).toEqual(
    house().sun({ ...BERLIN, unix: Date.UTC(2026, 5, 21, 10) / 1000 }),
  );
});

test("in Select a viewer's slider plays nothing", () => {
  const { editor, later } = bench(scene(house()), { zone: ZONE, at: MIDSUMMER });

  editor.act("level.ertrag");
  editor.time({ play: "day" });
  later(DAY_PLAY);

  expect(editor.view.time).toBeUndefined();
});
